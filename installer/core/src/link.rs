//! How the installer and the card writer talk (page 18, steps 22 to 29).
//!
//! The writer runs with admin rights, started through the computer's own prompt, which can't
//! pass it input or show its output as it runs. So the installer listens on 127.0.0.1, on a
//! random port, and the writer connects back with a one-time token given on its command line.
//! The setup file (with the Wi-Fi password and sign-ins) goes over this connection, never on a
//! command line or in a file, and the writer's progress comes back the same way.
//!
//! Each message is one line of JSON. The setup file follows its header as raw bytes.

use std::io::{self, BufRead, Write};

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

use crate::ErrorKind;

/// Longer lines are refused, so nothing can make either side hold a huge line.
pub const MAX_LINE: usize = 4096;
/// The setup file is a few kilobytes; the backend refuses more than 256 KiB.
pub const MAX_SETUP: usize = 256 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Phase {
    Download,
    Write,
    Check,
    Setup,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum FromWriter {
    Hello { token: String },
    Progress { phase: Phase, done: u64, total: u64 },
    Done,
    Failed { kind: ErrorKind },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ToWriter {
    /// `len` bytes of setup file follow; 0 means there is none.
    Setup { len: usize },
    Cancel,
}

pub fn send<W: Write, T: Serialize>(mut w: W, message: &T) -> io::Result<()> {
    let mut line = serde_json::to_vec(message).map_err(io::Error::other)?;
    line.push(b'\n');
    w.write_all(&line)?;
    w.flush()
}

/// The next message, or None when the other side has gone.
pub fn receive<R: BufRead, T: DeserializeOwned>(r: R) -> io::Result<Option<T>> {
    let mut line = Vec::new();
    let n = r.take(MAX_LINE as u64 + 1).read_until(b'\n', &mut line)?;
    if n == 0 {
        return Ok(None);
    }
    if line.last() != Some(&b'\n') {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "line too long"));
    }
    serde_json::from_slice(&line).map(Some).map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "not a message"))
}

/// Send the setup file: its header, then its bytes.
pub fn send_setup<W: Write>(mut w: W, file: Option<&[u8]>) -> io::Result<()> {
    let bytes = file.unwrap_or(&[]);
    send(&mut w, &ToWriter::Setup { len: bytes.len() })?;
    w.write_all(bytes)?;
    w.flush()
}

/// Read the setup file the installer sends first.
pub fn receive_setup<R: BufRead>(mut r: R) -> io::Result<Option<Zeroizing<Vec<u8>>>> {
    match receive::<_, ToWriter>(&mut r)? {
        Some(ToWriter::Setup { len: 0 }) => Ok(None),
        Some(ToWriter::Setup { len }) if len <= MAX_SETUP => {
            let mut buf = Zeroizing::new(vec![0u8; len]);
            r.read_exact(&mut buf)?;
            Ok(Some(buf))
        }
        _ => Err(io::Error::new(io::ErrorKind::InvalidData, "no setup header")),
    }
}

/// A new one-time token: 32 random bytes as hex.
pub fn new_token() -> String {
    let mut bytes = [0u8; 32];
    getrandom::getrandom(&mut bytes).expect("the system has no random source");
    hex::encode(bytes)
}

/// Compare tokens without stopping at the first difference.
pub fn same_token(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn messages_go_both_ways() {
        let mut wire = Vec::new();
        send(&mut wire, &FromWriter::Hello { token: "t".into() }).unwrap();
        send(&mut wire, &FromWriter::Progress { phase: Phase::Write, done: 5, total: 10 }).unwrap();
        send(&mut wire, &FromWriter::Failed { kind: ErrorKind::CardRemoved }).unwrap();
        send(&mut wire, &FromWriter::Done).unwrap();
        let text = String::from_utf8(wire.clone()).unwrap();
        assert!(text.contains(r#"{"type":"progress","phase":"write","done":5,"total":10}"#));
        assert!(text.contains(r#"{"type":"failed","kind":"card_removed"}"#));

        let mut r = Cursor::new(wire);
        assert_eq!(receive::<_, FromWriter>(&mut r).unwrap(), Some(FromWriter::Hello { token: "t".into() }));
        assert!(matches!(receive::<_, FromWriter>(&mut r).unwrap(), Some(FromWriter::Progress { done: 5, .. })));
        assert_eq!(receive::<_, FromWriter>(&mut r).unwrap(), Some(FromWriter::Failed { kind: ErrorKind::CardRemoved }));
        assert_eq!(receive::<_, FromWriter>(&mut r).unwrap(), Some(FromWriter::Done));
        assert_eq!(receive::<_, FromWriter>(&mut r).unwrap(), None);
    }

    #[test]
    fn the_setup_file_follows_its_header() {
        let mut wire = Vec::new();
        send_setup(&mut wire, Some(b"{\"wifi\":1}\n{}")).unwrap();
        send(&mut wire, &ToWriter::Cancel).unwrap();
        let mut r = Cursor::new(wire);
        assert_eq!(receive_setup(&mut r).unwrap().unwrap().as_slice(), b"{\"wifi\":1}\n{}");
        assert_eq!(receive::<_, ToWriter>(&mut r).unwrap(), Some(ToWriter::Cancel));

        let mut none = Vec::new();
        send_setup(&mut none, None).unwrap();
        assert!(receive_setup(Cursor::new(none)).unwrap().is_none());
    }

    #[test]
    fn refuses_long_lines_bad_messages_and_huge_files() {
        let long = format!("{}\n", "x".repeat(MAX_LINE + 10));
        assert!(receive::<_, ToWriter>(Cursor::new(long)).is_err());
        assert!(receive::<_, ToWriter>(Cursor::new("{\"type\":\"format_disk\"}\n")).is_err());
        let huge = format!("{{\"type\":\"setup\",\"len\":{}}}\n", MAX_SETUP + 1);
        assert!(receive_setup(Cursor::new(huge)).is_err());
        assert!(receive_setup(Cursor::new("{\"type\":\"cancel\"}\n")).is_err());
    }

    #[test]
    fn tokens_are_random_and_compared_whole() {
        let (a, b) = (new_token(), new_token());
        assert_eq!(a.len(), 64);
        assert_ne!(a, b);
        assert!(same_token(&a, &a.clone()));
        assert!(!same_token(&a, &b));
        assert!(!same_token(&a, &a[..63]));
    }
}
