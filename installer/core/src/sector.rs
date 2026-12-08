//! Whole-sector reads and writes on a raw card.
//!
//! A raw card on a Mac (/dev/rdiskN) or Windows (\\.\PhysicalDriveN) only takes reads and writes
//! of whole 512 byte sectors at sector boundaries. Writing the setup file into the FAT boot
//! partition makes small, uneven ones, so this turns each into reading the sector, changing it
//! and writing it back.

use std::io::{self, Read, Seek, SeekFrom, Write};

pub const SECTOR: u64 = 512;

pub struct SectorIo<T> {
    inner: T,
    pos: u64,
}

impl<T: Read + Write + Seek> SectorIo<T> {
    pub fn new(inner: T) -> Self {
        Self { inner, pos: 0 }
    }

    fn load(&mut self, sector: u64) -> io::Result<[u8; SECTOR as usize]> {
        let mut buf = [0u8; SECTOR as usize];
        self.inner.seek(SeekFrom::Start(sector * SECTOR))?;
        self.inner.read_exact(&mut buf)?;
        Ok(buf)
    }
}

impl<T: Read + Write + Seek> Read for SectorIo<T> {
    fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
        if out.is_empty() {
            return Ok(0);
        }
        let sector = self.pos / SECTOR;
        let at = (self.pos % SECTOR) as usize;
        let buf = self.load(sector)?;
        let n = out.len().min(SECTOR as usize - at);
        out[..n].copy_from_slice(&buf[at..at + n]);
        self.pos += n as u64;
        Ok(n)
    }
}

impl<T: Read + Write + Seek> Write for SectorIo<T> {
    fn write(&mut self, data: &[u8]) -> io::Result<usize> {
        if data.is_empty() {
            return Ok(0);
        }
        let sector = self.pos / SECTOR;
        let at = (self.pos % SECTOR) as usize;
        let n = data.len().min(SECTOR as usize - at);
        let mut buf = if at == 0 && n == SECTOR as usize { [0u8; SECTOR as usize] } else { self.load(sector)? };
        buf[at..at + n].copy_from_slice(&data[..n]);
        self.inner.seek(SeekFrom::Start(sector * SECTOR))?;
        self.inner.write_all(&buf)?;
        self.pos += n as u64;
        Ok(n)
    }

    fn flush(&mut self) -> io::Result<()> {
        self.inner.flush()
    }
}

impl<T: Read + Write + Seek> Seek for SectorIo<T> {
    fn seek(&mut self, to: SeekFrom) -> io::Result<u64> {
        let next = match to {
            SeekFrom::Start(n) => Some(n),
            SeekFrom::Current(d) => self.pos.checked_add_signed(d),
            // Nothing that writes the setup file seeks from the end of the card.
            SeekFrom::End(_) => return Err(io::Error::new(io::ErrorKind::Unsupported, "no seek from the end")),
        };
        self.pos = next.ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "before the start"))?;
        Ok(self.pos)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    /// A card that refuses anything but whole sectors, as a raw card does.
    struct Strict(Cursor<Vec<u8>>);

    fn whole(pos: u64, len: usize) -> io::Result<()> {
        if !pos.is_multiple_of(SECTOR) || !(len as u64).is_multiple_of(SECTOR) {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "not whole sectors"));
        }
        Ok(())
    }

    impl Read for Strict {
        fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
            whole(self.0.position(), buf.len())?;
            self.0.read(buf)
        }
    }
    impl Write for Strict {
        fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
            whole(self.0.position(), buf.len())?;
            self.0.write(buf)
        }
        fn flush(&mut self) -> io::Result<()> {
            Ok(())
        }
    }
    impl Seek for Strict {
        fn seek(&mut self, to: SeekFrom) -> io::Result<u64> {
            self.0.seek(to)
        }
    }

    #[test]
    fn small_uneven_writes_and_reads_work_on_a_strict_card() {
        let mut card = SectorIo::new(Strict(Cursor::new(vec![7u8; 4096])));
        card.seek(SeekFrom::Start(510)).unwrap();
        card.write_all(b"hello across a sector edge").unwrap();
        card.seek(SeekFrom::Current(-26)).unwrap();
        let mut back = [0u8; 26];
        card.read_exact(&mut back).unwrap();
        assert_eq!(&back, b"hello across a sector edge");
        let raw = card.inner.0.into_inner();
        assert_eq!(raw[509], 7, "the bytes around are kept");
        assert_eq!(raw[536], 7);
    }

    #[test]
    fn a_whole_sector_is_written_without_reading_it() {
        let mut card = SectorIo::new(Strict(Cursor::new(vec![0u8; 1024])));
        card.seek(SeekFrom::Start(512)).unwrap();
        card.write_all(&[1u8; 512]).unwrap();
        assert!(card.inner.0.get_ref()[512..].iter().all(|b| *b == 1));
    }

    #[test]
    fn the_fat_partition_works_through_it() {
        // The same check as setup.rs, but on a card that only takes whole sectors.
        let mut disk = vec![0u8; 24 * 1024 * 1024];
        disk[446 + 4] = 0x0c;
        disk[446 + 8..446 + 12].copy_from_slice(&8192u32.to_le_bytes());
        disk[446 + 12..446 + 16].copy_from_slice(&32768u32.to_le_bytes());
        disk[510] = 0x55;
        disk[511] = 0xaa;
        let mut card = SectorIo::new(Strict(Cursor::new(disk)));
        {
            let mut part = fscommon::StreamSlice::new(&mut card, 8192 * 512, (8192 + 32768) * 512).unwrap();
            fatfs::format_volume(&mut part, fatfs::FormatVolumeOptions::new()).unwrap();
        }
        crate::setup::inject(&mut card, b"{\"format\":1}").unwrap();
        let part = fscommon::StreamSlice::new(&mut card, 8192 * 512, (8192 + 32768) * 512).unwrap();
        let fs = fatfs::FileSystem::new(part, fatfs::FsOptions::new()).unwrap();
        let mut s = String::new();
        fs.root_dir().open_file(crate::setup::FILE_NAME).unwrap().read_to_string(&mut s).unwrap();
        assert_eq!(s, "{\"format\":1}");
    }

    #[test]
    fn no_seeking_before_the_start_or_from_the_end() {
        let mut card = SectorIo::new(Cursor::new(vec![0u8; 512]));
        assert!(card.seek(SeekFrom::Current(-1)).is_err());
        assert!(card.seek(SeekFrom::End(0)).is_err());
    }
}
