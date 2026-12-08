//! The card writer: the one part of the installer that runs with admin rights (page 18,
//! steps 22 to 29). The installer starts it through the computer's own prompt
//! (`opencal_installer::elevate`), with:
//!
//!   --device <card id> --image <.img.xz> --port <installer's port> --token-file <path>
//!
//! It reads and deletes the token file, connects to the installer on 127.0.0.1, gets the setup
//! file over that connection, checks again that the device is a removable card, writes, checks
//! and finishes it, and reports each step back. It never prints or logs the setup file.

use std::fs::File;
use std::io::BufReader;
use std::net::{Ipv4Addr, TcpStream};
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use opencal_installer::link::{self, FromWriter, Phase, ToWriter};
use opencal_installer::{cards, job, platform, release, ErrorKind};

struct Args {
    device: String,
    image: PathBuf,
    port: u16,
    token_file: PathBuf,
}

fn args() -> Option<Args> {
    let mut device = None;
    let mut image = None;
    let mut port = None;
    let mut token_file = None;
    let mut it = std::env::args().skip(1);
    while let Some(flag) = it.next() {
        let value = it.next()?;
        match flag.as_str() {
            "--device" => device = Some(value),
            "--image" => image = Some(PathBuf::from(value)),
            "--port" => port = value.parse().ok(),
            "--token-file" => token_file = Some(PathBuf::from(value)),
            _ => return None,
        }
    }
    Some(Args { device: device?, image: image?, port: port?, token_file: token_file? })
}

fn main() -> ExitCode {
    let Some(args) = args() else {
        eprintln!("opencal-card-writer is started by the openCal installer.");
        return ExitCode::from(2);
    };
    let token = std::fs::read_to_string(&args.token_file).unwrap_or_default();
    let _ = std::fs::remove_file(&args.token_file);
    let Ok(stream) = TcpStream::connect((Ipv4Addr::LOCALHOST, args.port)) else { return ExitCode::from(3) };
    let out = Arc::new(Mutex::new(stream.try_clone().expect("a socket clone")));
    let say = |m: &FromWriter| {
        let _ = link::send(&mut *out.lock().unwrap(), m);
    };
    say(&FromWriter::Hello { token: token.trim().to_string() });

    let mut input = BufReader::new(stream);
    let setup = match link::receive_setup(&mut input) {
        Ok(s) => s,
        Err(_) => return ExitCode::from(4),
    };

    // Cancel can come at any time while the card is written.
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let cancel = cancel.clone();
        std::thread::spawn(move || {
            while let Ok(Some(m)) = link::receive::<_, ToWriter>(&mut input) {
                if m == ToWriter::Cancel {
                    cancel.store(true, Ordering::Relaxed);
                }
            }
            // The installer closed: stop rather than write a card nobody is watching.
            cancel.store(true, Ordering::Relaxed);
        });
    }

    let result = write(&args, setup.as_deref().map(|v| v.as_slice()), &cancel, &|phase, done, total| {
        say(&FromWriter::Progress { phase, done, total })
    });
    drop(setup);
    match result {
        Ok(()) => {
            say(&FromWriter::Done);
            ExitCode::SUCCESS
        }
        Err(kind) => {
            say(&FromWriter::Failed { kind });
            ExitCode::from(1)
        }
    }
}

fn write(args: &Args, setup: Option<&[u8]>, cancel: &AtomicBool, report: &dyn Fn(Phase, u64, u64)) -> Result<(), ErrorKind> {
    // Checked again here, with admin rights, whatever the installer asked for.
    let name = args.image.file_name().and_then(|n| n.to_str()).unwrap_or("");
    if !release::image_file_name_ok(name) {
        return Err(ErrorKind::BadImage);
    }
    let now = platform::list_cards()?;
    if !cards::still_writable(&args.device, &now) {
        return Err(ErrorKind::NotACard);
    }
    let image = File::open(&args.image).map_err(|_| ErrorKind::BadImage)?;
    let xz_len = image.metadata().map(|m| m.len()).unwrap_or(0);

    platform::prepare(&args.device)?;
    let card = platform::open_card(&args.device)
        .map_err(|e| {
            // The system's error number only, for whoever runs this by hand: never a path.
            eprintln!("opencal-card-writer: couldn't open the card (os error {})", e.raw_os_error().unwrap_or(0));
            if e.kind() == std::io::ErrorKind::PermissionDenied { ErrorKind::NotAllowed } else { ErrorKind::CardRemoved }
        })?;
    let result = job::run(BufReader::new(image), xz_len, card, setup, cancel, report);
    platform::finish(&args.device);
    result
}
