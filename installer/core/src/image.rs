//! Writing an `.img.xz` to a card and reading it back (page 18, steps 24 to 27).
//!
//! The image is unpacked as it is written, in 4 MiB pieces, while a SHA-256 of every byte is
//! kept. Then the card is read back and hashed again. Cards take whole 512 byte sectors, so the
//! last piece is padded with zeros, and the padding isn't part of either hash.
//! Works on any reader and writer, so tests use files in memory and the writer uses the card.

use std::io::{self, BufReader, Read, Write};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;

use sha2::{Digest, Sha256};

use crate::ErrorKind;

pub const SECTOR: usize = 512;
pub const CHUNK: usize = 4 * 1024 * 1024;

/// SHA-256 of everything a reader gives, for the downloaded file's checksum.
pub fn sha256_of<R: Read>(mut r: R) -> io::Result<[u8; 32]> {
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 1 << 20];
    loop {
        let n = r.read(&mut buf)?;
        if n == 0 {
            return Ok(hasher.finalize().into());
        }
        hasher.update(&buf[..n]);
    }
}

/// Counts what has been read, so progress can follow the compressed file.
struct Counting<R> {
    inner: R,
    count: Arc<AtomicU64>,
}

impl<R: Read> Read for Counting<R> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let n = self.inner.read(buf)?;
        self.count.fetch_add(n as u64, Ordering::Relaxed);
        Ok(n)
    }
}

fn device_error(e: &io::Error) -> ErrorKind {
    if e.kind() == io::ErrorKind::PermissionDenied {
        ErrorKind::NotAllowed
    } else {
        ErrorKind::CardRemoved
    }
}

/// Takes the unpacked image, writes whole pieces to the card, and remembers why it stopped.
struct CardSink<'a, W: Write, F: FnMut(u64)> {
    out: W,
    buf: Vec<u8>,
    hasher: Sha256,
    len: u64,
    cancel: &'a AtomicBool,
    read: Arc<AtomicU64>,
    progress: F,
    failure: Option<ErrorKind>,
}

impl<W: Write, F: FnMut(u64)> CardSink<'_, W, F> {
    fn flush_piece(&mut self, n: usize) -> io::Result<()> {
        if self.cancel.load(Ordering::Relaxed) {
            self.failure = Some(ErrorKind::Cancelled);
            // Not Interrupted: writers retry that kind forever.
            return Err(io::Error::other("cancelled"));
        }
        if let Err(e) = self.out.write_all(&self.buf[..n]) {
            self.failure = Some(device_error(&e));
            return Err(e);
        }
        self.buf.drain(..n);
        (self.progress)(self.read.load(Ordering::Relaxed));
        Ok(())
    }

    fn finish(mut self) -> Result<(u64, [u8; 32]), ErrorKind> {
        let rest = self.buf.len();
        if rest > 0 {
            let padded = rest.div_ceil(SECTOR) * SECTOR;
            self.buf.resize(padded, 0);
            self.flush_piece(padded).map_err(|_| self.failure.unwrap_or(ErrorKind::CardRemoved))?;
        }
        self.out.flush().map_err(|e| device_error(&e))?;
        Ok((self.len, self.hasher.finalize().into()))
    }
}

impl<W: Write, F: FnMut(u64)> Write for CardSink<'_, W, F> {
    fn write(&mut self, data: &[u8]) -> io::Result<usize> {
        self.hasher.update(data);
        self.len += data.len() as u64;
        self.buf.extend_from_slice(data);
        while self.buf.len() >= CHUNK {
            self.flush_piece(CHUNK)?;
        }
        Ok(data.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

/// Unpack `xz` onto `card`. `progress` gets how many compressed bytes have been read.
/// Returns the image's length and SHA-256, for `verify`.
pub fn write_xz<R: Read, W: Write>(
    xz: R,
    card: W,
    cancel: &AtomicBool,
    progress: impl FnMut(u64),
) -> Result<(u64, [u8; 32]), ErrorKind> {
    let read = Arc::new(AtomicU64::new(0));
    let mut input = BufReader::new(Counting { inner: xz, count: read.clone() });
    let mut sink = CardSink {
        out: card,
        buf: Vec::with_capacity(CHUNK * 2),
        hasher: Sha256::new(),
        len: 0,
        cancel,
        read,
        progress,
        failure: None,
    };
    match lzma_rs::xz_decompress(&mut input, &mut sink) {
        Ok(()) if sink.len > 0 => sink.finish(),
        Ok(()) => Err(ErrorKind::BadImage),
        // Our own stop (a card error or Cancel) comes back as an I/O error from the unpacker.
        Err(_) => Err(sink.failure.unwrap_or(ErrorKind::BadImage)),
    }
}

/// Read `len` bytes back from the card and compare their SHA-256. `progress` gets bytes read.
pub fn verify<R: Read>(
    mut card: R,
    len: u64,
    expected: &[u8; 32],
    cancel: &AtomicBool,
    mut progress: impl FnMut(u64),
) -> Result<(), ErrorKind> {
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; CHUNK];
    let mut done: u64 = 0;
    while done < len {
        if cancel.load(Ordering::Relaxed) {
            return Err(ErrorKind::Cancelled);
        }
        // Whole sectors only, as a raw card wants.
        let want = ((len - done).min(CHUNK as u64) as usize).div_ceil(SECTOR) * SECTOR;
        let mut got = 0;
        while got < want {
            match card.read(&mut buf[got..want]) {
                Ok(0) => return Err(ErrorKind::CheckFailed),
                Ok(n) => got += n,
                Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
                Err(e) => return Err(device_error(&e)),
            }
        }
        let keep = (len - done).min(want as u64) as usize;
        hasher.update(&buf[..keep]);
        done += keep as u64;
        progress(done);
    }
    let got: [u8; 32] = hasher.finalize().into();
    if &got == expected {
        Ok(())
    } else {
        Err(ErrorKind::CheckFailed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    /// An image that isn't a whole number of sectors or pieces.
    fn image() -> Vec<u8> {
        (0..CHUNK + 1_000_003).map(|i| (i * 31 % 251) as u8).collect()
    }

    fn xz(data: &[u8]) -> Vec<u8> {
        let mut out = Vec::new();
        lzma_rs::xz_compress(&mut Cursor::new(data), &mut out).unwrap();
        out
    }

    #[test]
    fn writes_the_image_then_checks_it() {
        let img = image();
        let packed = xz(&img);
        let mut card = Vec::new();
        let mut seen = Vec::new();
        let (len, hash) = write_xz(Cursor::new(&packed), &mut card, &AtomicBool::new(false), |n| seen.push(n)).unwrap();

        assert_eq!(len, img.len() as u64);
        assert_eq!(card.len() % SECTOR, 0, "whole sectors");
        assert_eq!(&card[..img.len()], &img[..]);
        assert!(card[img.len()..].iter().all(|b| *b == 0), "padding is zeros");
        assert_eq!(hash, <[u8; 32]>::from(Sha256::digest(&img)));
        assert!(!seen.is_empty() && seen.windows(2).all(|w| w[0] <= w[1]) && *seen.last().unwrap() <= packed.len() as u64);

        let mut read = Vec::new();
        verify(Cursor::new(&card), len, &hash, &AtomicBool::new(false), |n| read.push(n)).unwrap();
        assert_eq!(*read.last().unwrap(), len);
    }

    #[test]
    fn a_changed_byte_fails_the_check() {
        let img = image();
        let mut card = Vec::new();
        let (len, hash) = write_xz(Cursor::new(xz(&img)), &mut card, &AtomicBool::new(false), |_| {}).unwrap();
        card[CHUNK + 17] ^= 1;
        assert_eq!(verify(Cursor::new(&card), len, &hash, &AtomicBool::new(false), |_| {}), Err(ErrorKind::CheckFailed));
    }

    #[test]
    fn a_short_card_fails_the_check() {
        let img = image();
        let mut card = Vec::new();
        let (len, hash) = write_xz(Cursor::new(xz(&img)), &mut card, &AtomicBool::new(false), |_| {}).unwrap();
        card.truncate(CHUNK);
        assert_eq!(verify(Cursor::new(&card), len, &hash, &AtomicBool::new(false), |_| {}), Err(ErrorKind::CheckFailed));
    }

    /// A card that goes away after `left` bytes, or refuses to be written.
    struct Card {
        left: usize,
        kind: io::ErrorKind,
    }

    impl Write for Card {
        fn write(&mut self, data: &[u8]) -> io::Result<usize> {
            if self.left < data.len() {
                return Err(io::Error::new(self.kind, "gone"));
            }
            self.left -= data.len();
            Ok(data.len())
        }
        fn flush(&mut self) -> io::Result<()> {
            Ok(())
        }
    }

    #[test]
    fn a_card_taken_out_while_writing() {
        let card = Card { left: CHUNK, kind: io::ErrorKind::Other };
        let packed = xz(&image());
        assert_eq!(write_xz(Cursor::new(packed), card, &AtomicBool::new(false), |_| {}), Err(ErrorKind::CardRemoved));
    }

    #[test]
    fn a_card_that_may_not_be_written() {
        let card = Card { left: 0, kind: io::ErrorKind::PermissionDenied };
        let packed = xz(&image());
        assert_eq!(write_xz(Cursor::new(packed), card, &AtomicBool::new(false), |_| {}), Err(ErrorKind::NotAllowed));
    }

    #[test]
    fn cancel_stops_at_the_next_piece() {
        let mut card = Vec::new();
        let packed = xz(&image());
        assert_eq!(write_xz(Cursor::new(packed), &mut card, &AtomicBool::new(true), |_| {}), Err(ErrorKind::Cancelled));
        assert!(card.is_empty());
        assert_eq!(verify(Cursor::new(vec![0u8; 1024]), 1024, &[0; 32], &AtomicBool::new(true), |_| {}), Err(ErrorKind::Cancelled));
    }

    #[test]
    fn a_file_that_isnt_xz() {
        let mut card = Vec::new();
        assert_eq!(write_xz(Cursor::new(b"not an image".to_vec()), &mut card, &AtomicBool::new(false), |_| {}), Err(ErrorKind::BadImage));
        assert_eq!(write_xz(Cursor::new(xz(b"")), &mut card, &AtomicBool::new(false), |_| {}), Err(ErrorKind::BadImage));
    }

    #[test]
    fn hashes_a_download() {
        assert_eq!(hex::encode(sha256_of(Cursor::new(b"abc")).unwrap()), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }
}
