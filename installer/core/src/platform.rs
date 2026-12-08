//! Running each computer's own tools: list cards, scan Wi-Fi, and get a card ready to write and
//! hand it back afterwards. The answers are read by the tested functions in `cards` and `wifi`;
//! this file only runs the programs. Nothing passed to a program here is secret.

use std::process::Command;

use crate::cards::{self, Card};
use crate::wifi::{self, Network};
use crate::ErrorKind;

fn output(program: &str, args: &[&str]) -> Option<Vec<u8>> {
    let out = Command::new(program).args(args).output().ok()?;
    out.status.success().then_some(out.stdout)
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
        let out = output("netsh", &["wlan", "show", "networks", "mode=bssid"]).ok_or(ErrorKind::Failed)?;
        Ok(wifi::from_netsh(&String::from_utf8_lossy(&out)))
    } else {
        let out = output("nmcli", &["-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "device", "wifi", "list", "--rescan", "yes"])
            .ok_or(ErrorKind::Failed)?;
        Ok(wifi::from_nmcli(&String::from_utf8_lossy(&out)))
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
