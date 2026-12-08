//! One card, start to finish, as the card writer runs it (page 18, steps 26 to 29): write the
//! image, read it back to check it, then add the setup file to the boot partition.
//! Works on anything that reads, writes and seeks, so a test can use a card in memory.

use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::sync::atomic::AtomicBool;

use crate::image;
use crate::link::Phase;
use crate::sector::SectorIo;
use crate::setup;
use crate::ErrorKind;

/// A card: read, write, seek, and push what was written out of every cache, so the check
/// reads the card itself and not the computer's memory.
pub trait Card: Read + Write + Seek {
    fn sync(&mut self) -> io::Result<()>;
}

impl Card for File {
    fn sync(&mut self) -> io::Result<()> {
        match self.sync_all() {
            // A Mac's raw disk (/dev/rdiskN) is never cached, and may not take a full sync:
            // "not supported", "not a typewriter" or "invalid argument" just mean that.
            Err(e) if e.kind() != io::ErrorKind::Unsupported && !matches!(e.raw_os_error(), Some(22 | 25 | 45 | 102)) => {
                return Err(e)
            }
            _ => {}
        }
        // Linux keeps a block device's pages in memory: drop them, so the check reads the card.
        #[cfg(target_os = "linux")]
        {
            use std::os::fd::AsRawFd;
            let path = format!("/proc/{}/fd/{}", std::process::id(), self.as_raw_fd());
            let _ = std::process::Command::new("blockdev").args(["--flushbufs", &path]).status();
        }
        Ok(())
    }
}

impl Card for io::Cursor<Vec<u8>> {
    fn sync(&mut self) -> io::Result<()> {
        Ok(())
    }
}

impl<T: Card + ?Sized> Card for &mut T {
    fn sync(&mut self) -> io::Result<()> {
        (**self).sync()
    }
}

/// `xz_len` is the image file's size, for progress while writing.
pub fn run<R: Read, C: Card>(
    xz: R,
    xz_len: u64,
    mut card: C,
    setup_file: Option<&[u8]>,
    cancel: &AtomicBool,
    mut report: impl FnMut(Phase, u64, u64),
) -> Result<(), ErrorKind> {
    let removed = |_: io::Error| ErrorKind::CardRemoved;
    card.seek(SeekFrom::Start(0)).map_err(removed)?;
    let (len, hash) = image::write_xz(xz, &mut card, cancel, |n| report(Phase::Write, n.min(xz_len), xz_len))?;
    card.sync().map_err(removed)?;

    card.seek(SeekFrom::Start(0)).map_err(removed)?;
    image::verify(&mut card, len, &hash, cancel, |n| report(Phase::Check, n, len))?;

    if let Some(file) = setup_file {
        report(Phase::Setup, 0, 0);
        setup::inject(SectorIo::new(&mut card), file)?;
        card.sync().map_err(removed)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    /// A tiny openCal-like image: an MBR, a FAT boot partition, then the rest.
    fn image_bytes() -> Vec<u8> {
        let mut disk = vec![0u8; (8192 + 16384 + 4096) * 512];
        disk[446 + 4] = 0x0c;
        disk[446 + 8..446 + 12].copy_from_slice(&8192u32.to_le_bytes());
        disk[446 + 12..446 + 16].copy_from_slice(&16384u32.to_le_bytes());
        disk[510] = 0x55;
        disk[511] = 0xaa;
        let mut c = Cursor::new(disk);
        {
            let mut part = fscommon::StreamSlice::new(&mut c, 8192 * 512, (8192 + 16384) * 512).unwrap();
            fatfs::format_volume(&mut part, fatfs::FormatVolumeOptions::new()).unwrap();
        }
        c.into_inner()
    }

    fn xz(data: &[u8]) -> Vec<u8> {
        let mut out = Vec::new();
        lzma_rs::xz_compress(&mut Cursor::new(data), &mut out).unwrap();
        out
    }

    fn setup_file_on(card: &mut Cursor<Vec<u8>>) -> Option<String> {
        let part = fscommon::StreamSlice::new(card, 8192 * 512, (8192 + 16384) * 512).unwrap();
        let fs = fatfs::FileSystem::new(part, fatfs::FsOptions::new()).unwrap();
        let mut s = String::new();
        let mut f = fs.root_dir().open_file(setup::FILE_NAME).ok()?;
        f.read_to_string(&mut s).unwrap();
        Some(s)
    }

    #[test]
    fn writes_checks_and_adds_the_setup_file() {
        let img = image_bytes();
        let packed = xz(&img);
        // An old card full of something else, bigger than the image.
        let mut card = Cursor::new(vec![0xffu8; img.len() + 1024 * 1024]);
        let mut phases = Vec::new();
        run(Cursor::new(&packed), packed.len() as u64, &mut card, Some(b"{\"format\":1,\"wifi\":null}".as_slice()), &AtomicBool::new(false),
            |p, _, _| if phases.last() != Some(&p) { phases.push(p) })
        .unwrap();

        assert_eq!(phases, [Phase::Write, Phase::Check, Phase::Setup]);
        assert_eq!(setup_file_on(&mut card).as_deref(), Some("{\"format\":1,\"wifi\":null}"));
        assert_eq!(&card.get_ref()[..446], &img[..446], "the image is on the card");
    }

    #[test]
    fn without_a_setup_file_the_card_is_just_the_image() {
        let img = image_bytes();
        let mut card = Cursor::new(vec![0u8; img.len()]);
        let packed = xz(&img);
        run(Cursor::new(&packed), packed.len() as u64, &mut card, None, &AtomicBool::new(false), |_, _, _| {}).unwrap();
        assert_eq!(card.get_ref(), &img);
        assert_eq!(setup_file_on(&mut card), None);
    }

    #[test]
    fn a_card_too_small_for_the_image_stops_with_card_removed() {
        let img = image_bytes();
        // A Cursor grows instead of failing, so use a fixed slice as the card.
        struct Fixed(Cursor<Box<[u8]>>);
        impl Read for Fixed { fn read(&mut self, b: &mut [u8]) -> io::Result<usize> { self.0.read(b) } }
        impl Write for Fixed {
            fn write(&mut self, b: &[u8]) -> io::Result<usize> {
                match self.0.write(b)? { 0 if !b.is_empty() => Err(io::Error::new(io::ErrorKind::WriteZero, "full")), n => Ok(n) }
            }
            fn flush(&mut self) -> io::Result<()> { Ok(()) }
        }
        impl Seek for Fixed { fn seek(&mut self, s: SeekFrom) -> io::Result<u64> { self.0.seek(s) } }
        impl Card for Fixed { fn sync(&mut self) -> io::Result<()> { Ok(()) } }
        let card = Fixed(Cursor::new(vec![0u8; 1024 * 1024].into_boxed_slice()));
        let packed = xz(&img);
        assert_eq!(run(Cursor::new(&packed), packed.len() as u64, card, None, &AtomicBool::new(false), |_, _, _| {}), Err(ErrorKind::CardRemoved));
    }
}
