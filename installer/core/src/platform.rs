//! Running each computer's own tools: list cards, scan Wi-Fi, and get a card ready to write and
//! hand it back afterwards. The answers are read by the tested functions in `cards` and `wifi`;
//! this file only runs the programs. Nothing passed to a program's arguments here is secret: the
//! Wi-Fi password for the check goes to nmcli's stdin, or into a Windows profile file that only
//! the person can read and that is deleted as soon as netsh has read it.

use std::process::Command;

use crate::cards::{self, Card};
use crate::wifi::{self, Join, Joined, NetshState, Network, WifiChoice};
use crate::ErrorKind;

fn output(program: &str, args: &[&str]) -> Option<Vec<u8>> {
    let out = Command::new(program).args(args).output().ok()?;
    out.status.success().then_some(out.stdout)
}

/// What a program printed, even when it failed, read in the C locale where the program has one.
fn capture(program: &str, args: &[&str]) -> Option<wifi::Output> {
    let out = Command::new(program).args(args).env("LC_ALL", "C").output().ok()?;
    let mut text = String::from_utf8_lossy(&out.stdout).into_owned();
    text.push_str(&String::from_utf8_lossy(&out.stderr));
    Some(wifi::Output { ok: out.status.success(), text })
}

fn run(program: &str, args: &[&str]) -> bool {
    Command::new(program).args(args).status().map(|s| s.success()).unwrap_or(false)
}

/// Removable cards on this computer, never its own disks.
pub fn list_cards() -> Result<Vec<Card>, ErrorKind> {
    if cfg!(target_os = "macos") {
        let list = output("diskutil", &["list", "-plist", "external", "physical"]).ok_or(ErrorKind::Failed)?;
        let boot = output("diskutil", &["info", "-plist", "/"]).and_then(|b| cards::mac_boot_disk(&b));
        let mut found = Vec::new();
        for disk in cards::mac_whole_disks(&list) {
            if let Some(info) = output("diskutil", &["info", "-plist", &disk]) {
                found.extend(cards::from_diskutil_info(&info, boot.as_deref()));
            }
        }
        Ok(found)
    } else if cfg!(target_os = "windows") {
        let out = output("powershell", &["-NoProfile", "-NonInteractive", "-Command", cards::WINDOWS_QUERY]).ok_or(ErrorKind::Failed)?;
        Ok(cards::from_windows(&String::from_utf8_lossy(&out)))
    } else {
        let out = output("lsblk", &["-J", "-b", "-o", "NAME,SIZE,RM,HOTPLUG,TRAN,TYPE,MODEL,VENDOR,MOUNTPOINTS"]).ok_or(ErrorKind::Failed)?;
        Ok(cards::from_lsblk(&String::from_utf8_lossy(&out)))
    }
}

/// Wi-Fi networks this computer can see.
pub fn scan_wifi() -> Result<Vec<Network>, ErrorKind> {
    if cfg!(target_os = "macos") {
        let out = output("system_profiler", &["SPAirPortDataType", "-json"]).ok_or(ErrorKind::Failed)?;
        Ok(wifi::from_system_profiler(&String::from_utf8_lossy(&out)))
    } else if cfg!(target_os = "windows") {
        wifi::scan_netsh(|args: &[&str]| capture("netsh", args))
    } else {
        wifi::scan_nmcli(|args: &[&str]| capture("nmcli", args))
    }
}

/// Checks the Wi-Fi password by joining the network from this computer (Windows and Linux; the
/// Mac's way is in installer/src-tauri/src/mac_wifi.rs).
pub fn check_wifi_password(choice: &WifiChoice) -> Result<(), ErrorKind> {
    if cfg!(target_os = "windows") {
        wifi::check_password(&mut NetshJoin, choice)
    } else {
        wifi::check_password(&mut NmcliJoin, choice)
    }
}

fn nmcli(args: &[&str]) -> Option<wifi::Output> {
    capture("nmcli", args)
}

struct NmcliJoin;

impl Join for NmcliJoin {
    fn current(&mut self) -> Option<String> {
        let out = nmcli(&["-t", "-f", "ACTIVE,SSID", "device", "wifi", "list", "--rescan", "no"])?;
        out.text.lines().find_map(|l| l.strip_prefix("yes:").filter(|s| !s.is_empty()).map(|s| s.replace("\\:", ":")))
    }

    fn join(&mut self, choice: &WifiChoice) -> Joined {
        let _ = nmcli(&["connection", "delete", "id", wifi::CHECK_PROFILE]);
        let hidden = if choice.hidden { "yes" } else { "no" };
        let added = nmcli(&[
            "connection", "add", "type", "wifi", "con-name", wifi::CHECK_PROFILE, "ifname", "*", "ssid", &choice.ssid,
            "connection.autoconnect", "no", "802-11-wireless.hidden", hidden, "wifi-sec.key-mgmt", "wpa-psk",
        ]);
        match added {
            None => return Joined::NoWifi,
            Some(o) if !o.ok => return wifi::nmcli_joined(1, &o.text),
            Some(_) => {}
        }
        // The password goes in on stdin, as nmcli's passwd-file, never in the arguments.
        let secret = zeroize::Zeroizing::new(format!(
            "802-11-wireless-security.psk:{}\n",
            choice.password.as_deref().unwrap_or("")
        ));
        let up = Command::new("nmcli")
            .args(["--wait", "30", "connection", "up", "id", wifi::CHECK_PROFILE, "passwd-file", "/dev/stdin"])
            .env("LC_ALL", "C")
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .spawn()
            .and_then(|mut child| {
                use std::io::Write;
                child.stdin.take().map(|mut i| i.write_all(secret.as_bytes())).transpose()?;
                child.wait_with_output()
            });
        match up {
            Ok(out) => {
                let mut text = String::from_utf8_lossy(&out.stdout).into_owned();
                text.push_str(&String::from_utf8_lossy(&out.stderr));
                wifi::nmcli_joined(out.status.code().unwrap_or(1), &text)
            }
            Err(_) => Joined::Failed,
        }
    }

    fn forget_tried(&mut self) {
        let _ = nmcli(&["connection", "delete", "id", wifi::CHECK_PROFILE]);
    }

    fn rejoin(&mut self, previous: &str) {
        // NetworkManager's own saved profile for that network, so no password is needed.
        let _ = nmcli(&["--wait", "20", "device", "wifi", "connect", previous]);
    }

    fn pause(&mut self, d: std::time::Duration) {
        std::thread::sleep(d);
    }
}

fn netsh(args: &[&str]) -> Option<wifi::Output> {
    capture("netsh", args)
}

struct NetshJoin;

impl NetshJoin {
    /// Adds the check's profile from a file only this person can read, deleted at once.
    fn add_profile(choice: &WifiChoice) -> Option<()> {
        let mut name = [0u8; 8];
        getrandom::getrandom(&mut name).ok()?;
        let path = std::env::temp_dir().join(format!("opencal-check-{}.xml", hex::encode(name)));
        let written = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
            .and_then(|mut f| std::io::Write::write_all(&mut f, wifi::netsh_profile(choice).as_bytes()));
        let added = written.is_ok().then(|| {
            netsh(&["wlan", "add", "profile", &format!("filename={}", path.display()), "user=current"])
        });
        let _ = std::fs::remove_file(&path);
        added.flatten().filter(|o| o.ok).map(|_| ())
    }
}

impl Join for NetshJoin {
    fn current(&mut self) -> Option<String> {
        wifi::netsh_ssid(&netsh(&["wlan", "show", "interfaces"])?.text)
    }

    fn join(&mut self, choice: &WifiChoice) -> Joined {
        if netsh(&["wlan", "show", "interfaces"]).is_none_or(|o| !o.ok) {
            return Joined::NoWifi;
        }
        if Self::add_profile(choice).is_none() {
            return Joined::Failed;
        }
        let name = format!("name={}", wifi::CHECK_PROFILE);
        if !netsh(&["wlan", "connect", &name]).is_some_and(|o| o.ok) {
            return Joined::NotFound;
        }
        // Windows answers at once and joins in the background: watch it for up to 25 seconds.
        let mut seen = 0;
        let mut tried = false;
        for _ in 0..25 {
            std::thread::sleep(std::time::Duration::from_secs(1));
            let text = netsh(&["wlan", "show", "interfaces"]).map(|o| o.text).unwrap_or_default();
            match wifi::netsh_state(&text, &choice.ssid) {
                NetshState::Connected => {
                    seen += 1;
                    if seen >= 3 {
                        return Joined::Yes;
                    }
                }
                NetshState::Trying => {
                    tried = true;
                    seen = 0;
                }
                NetshState::Off => {
                    seen = 0;
                    if tried {
                        return Joined::WrongPassword;
                    }
                }
            }
        }
        if tried { Joined::WrongPassword } else { Joined::NotFound }
    }

    fn forget_tried(&mut self) {
        let _ = netsh(&["wlan", "delete", "profile", &format!("name={}", wifi::CHECK_PROFILE)]);
    }

    fn rejoin(&mut self, previous: &str) {
        // Windows names a network's saved profile after the network.
        let _ = netsh(&["wlan", "connect", &format!("name={previous}")]);
    }

    fn pause(&mut self, d: std::time::Duration) {
        std::thread::sleep(d);
    }
}

/// What the writer opens for a card id: the Mac's faster raw device, the others as they are.
pub fn raw_path(id: &str) -> String {
    match id.strip_prefix("/dev/disk") {
        Some(n) if cfg!(target_os = "macos") => format!("/dev/rdisk{n}"),
        _ => id.to_string(),
    }
}

fn windows_disk_number(id: &str) -> Option<&str> {
    id.strip_prefix(r"\\.\PhysicalDrive").filter(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
}

/// Open the card to read and write it whole.
///
/// On a Mac even an admin can't open a removable drive's raw device (macOS privacy protection
/// answers "operation not permitted"). Apple's `authopen` asks for the password with the Mac's
/// own dialog and passes the open device back over a socket, as Raspberry Pi Imager does. So on
/// a Mac the writer runs as the person, and admin rights cover only this one device.
pub fn open_card(id: &str) -> std::io::Result<std::fs::File> {
    #[cfg(target_os = "macos")]
    {
        authopen(&raw_path(id))
    }
    #[cfg(not(target_os = "macos"))]
    {
        std::fs::OpenOptions::new().read(true).write(true).open(raw_path(id))
    }
}

#[cfg(target_os = "macos")]
fn authopen(path: &str) -> std::io::Result<std::fs::File> {
    use std::io::{Error, ErrorKind as Io};
    use std::os::fd::{FromRawFd, OwnedFd};
    use std::os::unix::net::UnixStream;
    use std::os::unix::io::AsRawFd;

    let (mine, theirs) = UnixStream::pair()?;
    let mut child = Command::new("/usr/libexec/authopen")
        .args(["-stdoutpipe", "-o", &libc::O_RDWR.to_string(), path])
        .stdout(OwnedFd::from(theirs))
        .spawn()?;

    // One message carrying the open file (SCM_RIGHTS).
    let mut byte = [0u8; 1];
    let mut iov = libc::iovec { iov_base: byte.as_mut_ptr().cast(), iov_len: 1 };
    let mut space = [0u8; 64];
    let mut msg: libc::msghdr = unsafe { std::mem::zeroed() };
    msg.msg_iov = &mut iov;
    msg.msg_iovlen = 1;
    msg.msg_control = space.as_mut_ptr().cast();
    msg.msg_controllen = space.len() as _;
    let n = unsafe { libc::recvmsg(mine.as_raw_fd(), &mut msg, 0) };
    let status = child.wait()?;
    if n < 0 {
        return Err(Error::last_os_error());
    }
    let cmsg = unsafe { libc::CMSG_FIRSTHDR(&msg) };
    if !status.success() || cmsg.is_null() || unsafe { (*cmsg).cmsg_type } != libc::SCM_RIGHTS {
        // authopen ends without a file when the password is refused.
        return Err(Error::new(Io::PermissionDenied, "not allowed"));
    }
    let fd = unsafe { std::ptr::read_unaligned(libc::CMSG_DATA(cmsg) as *const libc::c_int) };
    Ok(unsafe { std::fs::File::from_raw_fd(fd) })
}

/// Let go of everything mounted from the card, so it can be written whole.
pub fn prepare(id: &str) -> Result<(), ErrorKind> {
    let ok = if cfg!(target_os = "macos") {
        run("diskutil", &["unmountDisk", "force", id])
    } else if cfg!(target_os = "windows") {
        let n = windows_disk_number(id).ok_or(ErrorKind::NotACard)?;
        run("powershell", &["-NoProfile", "-NonInteractive", "-Command", &format!("Set-Disk -Number {n} -IsOffline $true")])
    } else {
        let mounts = std::fs::read_to_string("/proc/mounts").unwrap_or_default();
        mounts
            .lines()
            .filter_map(|l| {
                let mut f = l.split_whitespace();
                let dev = f.next()?;
                let at = f.next()?;
                (dev == id || (dev.starts_with(id) && dev[id.len()..].trim_start_matches('p').bytes().all(|b| b.is_ascii_digit())))
                    .then(|| at.replace("\\040", " "))
            })
            .all(|at| run("umount", &[&at]))
    };
    if !ok {
        eprintln!("opencal-card-writer: couldn't unmount the card");
    }
    ok.then_some(()).ok_or(ErrorKind::NotAllowed)
}

/// Hand the card back: eject it on a Mac, bring it back online on Windows. Best effort.
pub fn finish(id: &str) {
    if cfg!(target_os = "macos") {
        run("diskutil", &["eject", id]);
    } else if cfg!(target_os = "windows") {
        if let Some(n) = windows_disk_number(id) {
            run("powershell", &["-NoProfile", "-NonInteractive", "-Command", &format!("Set-Disk -Number {n} -IsOffline $false")]);
        }
    } else {
        run("sync", &[]);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_disk_numbers_only() {
        assert_eq!(windows_disk_number(r"\\.\PhysicalDrive2"), Some("2"));
        assert_eq!(windows_disk_number(r"\\.\PhysicalDrive2; Format-Volume"), None);
        assert_eq!(windows_disk_number(r"\\.\PhysicalDrive"), None);
        assert_eq!(windows_disk_number("/dev/sdb"), None);
    }

    /// Reads this computer's real disks and Wi-Fi; changes nothing. Run by hand:
    /// cargo test -p opencal-installer-core -- --ignored --nocapture this_computer
    #[test]
    #[ignore]
    fn this_computer() {
        let cards = list_cards().expect("the disk list");
        println!("cards: {cards:#?}");
        assert!(cards.iter().all(|c| c.id != "/dev/disk0" && c.id != "/dev/sda"));
        match scan_wifi() {
            Ok(n) => println!("wifi: {} networks, first: {:?}", n.len(), n.first().map(|n| (n.bars, n.secure))),
            Err(e) => println!("wifi: {e:?}"),
        }
    }

    #[test]
    fn raw_path_keeps_other_ids() {
        assert_eq!(raw_path("/dev/sdb"), "/dev/sdb");
        if cfg!(target_os = "macos") {
            assert_eq!(raw_path("/dev/disk4"), "/dev/rdisk4");
        }
    }
}
