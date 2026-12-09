//! The openCal SD card installer's core (issue #79, page 18 of the diagrams).
//!
//! Everything here can be tested without a window, a network or a real card:
//! - `release`: finds the newest image on GitHub and its checksum.
//! - `cards`: lists removable cards only, from each computer's own disk tool.
//! - `wifi`: reads each computer's Wi-Fi scan.
//! - `image`: writes an `.img.xz` to a card and reads it back to check it.
//! - `setup`: builds the setup file and writes it into the card's boot partition.
//! - `link`: how the installer and the card writer, which runs with admin rights, talk.
//! - `elevate`: starts the card writer with the computer's own admin prompt.
//! - `sector`: whole-sector access to a raw card, for the setup file.
//! - `platform`: runs each computer's own disk and Wi-Fi tools (not unit tested: it only runs them).
//!
//! Secrets (the Wi-Fi password and the calendar sign-ins) live in `Zeroizing` buffers, are never
//! put on a command line, in a log line or in an error, and are wiped from memory when dropped.

pub mod cards;
pub mod elevate;
pub mod image;
pub mod job;
pub mod link;
pub mod platform;
pub mod release;
pub mod sector;
pub mod setup;
pub mod wifi;

use serde::{Deserialize, Serialize};

/// What went wrong, as one word the screens turn into words (frontend/src/lib/installer.js).
/// Never carries a path, a URL or a secret.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ErrorKind {
    /// The card went away, or stopped answering, while it was written.
    CardRemoved,
    /// What was read back didn't match what was written.
    CheckFailed,
    /// The download failed or didn't match its checksum.
    DownloadFailed,
    /// The person said no to the admin prompt, or the card is locked.
    NotAllowed,
    /// The chosen card isn't a removable card any more.
    NotACard,
    /// The image file isn't an openCal image.
    BadImage,
    /// Cancel was pressed.
    Cancelled,
    /// The computer hides Wi-Fi names until the installer may use Location.
    LocationOff,
    /// The Wi-Fi password didn't work when this computer tried it.
    WrongPassword,
    /// The chosen Wi-Fi network isn't in range of this computer.
    NetworkGone,
    /// After checking the password, this computer didn't get back on its own network.
    NotBack,
    /// Anything else.
    Failed,
}

#[derive(Debug, Serialize)]
pub struct Error {
    pub kind: ErrorKind,
}

impl Error {
    pub fn new(kind: ErrorKind) -> Self {
        Self { kind }
    }
}

impl From<ErrorKind> for Error {
    fn from(kind: ErrorKind) -> Self {
        Self { kind }
    }
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{:?}", self.kind)
    }
}

impl std::error::Error for Error {}
