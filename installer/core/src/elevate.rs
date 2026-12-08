//! Starting the card writer with admin rights, through each computer's own prompt (page 18,
//! step 22): Windows' UAC, Linux's pkexec. On a Mac the writer runs as the person and only the
//! card is opened with admin rights, through the Mac's own dialog (`platform::open_card`).
//!
//! The command line holds only the card, the image file, a port and the path of a token file,
//! nothing secret. Command lines can be seen by other users, so the one-time token is in a file
//! only this user can read (in their own temp folder), and the writer deletes it once read.

use std::path::Path;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Plan {
    pub program: String,
    pub args: Vec<String>,
}

impl Plan {
    pub fn command(&self) -> std::process::Command {
        let mut c = std::process::Command::new(&self.program);
        c.args(&self.args);
        c
    }
}

pub fn writer_args(device: &str, image: &Path, port: u16, token_file: &Path) -> Vec<String> {
    vec![
        "--device".into(),
        device.into(),
        "--image".into(),
        image.to_string_lossy().into_owned(),
        "--port".into(),
        port.to_string(),
        "--token-file".into(),
        token_file.to_string_lossy().into_owned(),
    ]
}

/// Mac: the writer runs as the person. It opens the card through `authopen`, which shows the
/// Mac's own password dialog (`platform::open_card`): even an admin can't open the raw card.
pub fn mac(writer: &Path, args: &[String]) -> Plan {
    Plan { program: writer.to_string_lossy().into_owned(), args: args.to_vec() }
}

/// Linux: pkexec shows the desktop's own password dialog.
pub fn linux(writer: &Path, args: &[String]) -> Plan {
    let mut all = vec![writer.to_string_lossy().into_owned()];
    all.extend(args.iter().cloned());
    Plan { program: "pkexec".into(), args: all }
}

fn powershell_string(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

/// Windows: Start-Process -Verb RunAs shows UAC. The writer's exit code is passed on.
pub fn windows(writer: &Path, args: &[String]) -> Plan {
    // Each argument in double quotes for the writer's command line; no argument has one.
    let list = args.iter().map(|a| format!("\"{a}\"")).collect::<Vec<_>>().join(" ");
    let script = format!(
        "$p = Start-Process -FilePath {} -ArgumentList {} -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode",
        powershell_string(&writer.to_string_lossy()),
        powershell_string(&list)
    );
    Plan { program: "powershell".into(), args: vec!["-NoProfile".into(), "-NonInteractive".into(), "-Command".into(), script] }
}

/// The plan for the computer this runs on.
pub fn for_this_computer(writer: &Path, args: &[String]) -> Plan {
    if cfg!(target_os = "macos") {
        mac(writer, args)
    } else if cfg!(target_os = "windows") {
        windows(writer, args)
    } else {
        linux(writer, args)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn args() -> Vec<String> {
        writer_args("/dev/disk4", &PathBuf::from("/Users/a b/Library/Caches/opencal-1.2.0.img.xz"), 51234, &PathBuf::from("/tmp/x/token"))
    }

    #[test]
    fn mac_runs_the_writer_as_the_person() {
        // No shell, so nothing in a path can be read as a command.
        let w = PathBuf::from("/Applications/openCal Installer.app/Contents/MacOS/opencal-card-writer");
        let p = mac(&w, &args());
        assert_eq!(p.program, w.to_string_lossy());
        assert_eq!(p.args, args());
    }

    #[test]
    fn a_quote_in_a_windows_path_cant_break_out() {
        let w = windows(&PathBuf::from(r"C:\O'Brien\w.exe"), &[]);
        assert!(w.args[3].contains(r"'C:\O''Brien\w.exe'"));
    }

    #[test]
    fn linux_and_windows() {
        let l = linux(&PathBuf::from("/opt/w"), &args());
        assert_eq!(l.program, "pkexec");
        assert_eq!(&l.args[..3], ["/opt/w", "--device", "/dev/disk4"]);
        let w = windows(&PathBuf::from(r"C:\Program Files\openCal\w.exe"), &args());
        assert_eq!(w.program, "powershell");
        assert!(w.args[3].contains("-Verb RunAs"));
        assert!(w.args[3].contains(r#""--port" "51234""#));
    }

    #[test]
    fn nothing_secret_is_on_the_command_line() {
        // Only these eight words, whatever is being set up: no token, no Wi-Fi, no sign-ins.
        let a = args();
        assert_eq!(a.len(), 8);
        assert_eq!(a[6], "--token-file");
    }
}
