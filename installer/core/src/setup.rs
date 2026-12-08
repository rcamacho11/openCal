//! The setup file on the card (page 18, steps 28 and 29; backend/opencal/setup_file.py reads it).
//!
//! It goes straight into the card's boot partition (the first one, FAT) through the same raw
//! handle the image was written with, so nothing has to be mounted on any computer.
//! It holds the Wi-Fi password and the calendar sign-ins in plain text until the wall's first
//! boot wipes it, so it is built in a buffer that is wiped when dropped.

use std::io::{self, Read, Seek, SeekFrom, Write};

use serde_json::{json, Value};
use zeroize::Zeroizing;

use crate::wifi::WifiChoice;
use crate::ErrorKind;

pub const FILE_NAME: &str = "opencal-setup.json";
pub const FORMAT: u64 = 1;

/// FAT partition types a Raspberry Pi OS boot partition can have.
const FAT_TYPES: [u8; 5] = [0x0c, 0x0b, 0x0e, 0x06, 0x04];

/// The setup file: the helper's export (people and calendars, `GET /api/setup/export`) plus the
/// Wi-Fi network. None when there is nothing to set up, so no file is written.
pub fn build(wifi: Option<&WifiChoice>, export: Option<&[u8]>) -> Result<Option<Zeroizing<Vec<u8>>>, ErrorKind> {
    let mut data: Value = match export {
        Some(bytes) => serde_json::from_slice(bytes).map_err(|_| ErrorKind::Failed)?,
        None => json!({ "format": FORMAT, "people": [], "accounts": [] }),
    };
    if data.get("format").and_then(Value::as_u64) != Some(FORMAT) {
        return Err(ErrorKind::Failed);
    }
    let calendars = data.get("accounts").and_then(Value::as_array).is_some_and(|a| !a.is_empty());
    if wifi.is_none() && !calendars {
        return Ok(None);
    }
    data["wifi"] = match wifi {
        Some(w) => json!({ "ssid": w.ssid, "password": w.password, "hidden": w.hidden }),
        None => Value::Null,
    };
    let bytes = Zeroizing::new(serde_json::to_vec(&data).map_err(|_| ErrorKind::Failed)?);
    // The Value held the secrets too; overwrite its strings before it is dropped.
    scrub(&mut data);
    Ok(Some(bytes))
}

fn scrub(v: &mut Value) {
    match v {
        Value::String(s) => zeroize::Zeroize::zeroize(s),
        Value::Array(a) => a.iter_mut().for_each(scrub),
        Value::Object(o) => o.values_mut().for_each(scrub),
        _ => {}
    }
}

/// Where the first partition starts and ends, in bytes, if it is FAT.
pub fn boot_partition(mbr: &[u8]) -> Option<(u64, u64)> {
    if mbr.len() < 512 || mbr[510] != 0x55 || mbr[511] != 0xaa {
        return None;
    }
    let entry = &mbr[446..462];
    if !FAT_TYPES.contains(&entry[4]) {
        return None;
    }
    let lba = u32::from_le_bytes(entry[8..12].try_into().ok()?) as u64;
    let sectors = u32::from_le_bytes(entry[12..16].try_into().ok()?) as u64;
    (lba > 0 && sectors > 0).then(|| (lba * 512, (lba + sectors) * 512))
}

/// Write the setup file into the boot partition of a card that has just been written.
pub fn inject<T: Read + Write + Seek>(mut card: T, file: &[u8]) -> Result<(), ErrorKind> {
    let mut mbr = [0u8; 512];
    card.seek(SeekFrom::Start(0)).map_err(|_| ErrorKind::CardRemoved)?;
    card.read_exact(&mut mbr).map_err(|_| ErrorKind::CardRemoved)?;
    let (start, end) = boot_partition(&mbr).ok_or(ErrorKind::BadImage)?;
    let part = fscommon::StreamSlice::new(card, start, end).map_err(|_| ErrorKind::CardRemoved)?;
    let fs = fatfs::FileSystem::new(part, fatfs::FsOptions::new()).map_err(|_| ErrorKind::BadImage)?;
    let written = (|| -> io::Result<()> {
        let mut f = fs.root_dir().create_file(FILE_NAME)?;
        f.truncate()?;
        f.write_all(file)?;
        f.flush()
    })();
    let closed = fs.unmount();
    written.and(closed).map_err(|_| ErrorKind::CardRemoved)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    const START_LBA: u32 = 8192;
    const SECTORS: u32 = 16384; // 8 MiB

    /// A small card: an MBR, then a FAT boot partition like Raspberry Pi OS has.
    fn card() -> Cursor<Vec<u8>> {
        let mut disk = vec![0u8; ((START_LBA + SECTORS) as usize + 2048) * 512];
        disk[446 + 4] = 0x0c;
        disk[446 + 8..446 + 12].copy_from_slice(&START_LBA.to_le_bytes());
        disk[446 + 12..446 + 16].copy_from_slice(&SECTORS.to_le_bytes());
        disk[510] = 0x55;
        disk[511] = 0xaa;
        let mut c = Cursor::new(disk);
        let start = START_LBA as u64 * 512;
        {
            let mut part = fscommon::StreamSlice::new(&mut c, start, start + SECTORS as u64 * 512).unwrap();
            fatfs::format_volume(&mut part, fatfs::FormatVolumeOptions::new()).unwrap();
        }
        c
    }

    fn read_back(c: &mut Cursor<Vec<u8>>) -> String {
        let start = START_LBA as u64 * 512;
        let part = fscommon::StreamSlice::new(c, start, start + SECTORS as u64 * 512).unwrap();
        let fs = fatfs::FileSystem::new(part, fatfs::FsOptions::new()).unwrap();
        let mut s = String::new();
        fs.root_dir().open_file(FILE_NAME).unwrap().read_to_string(&mut s).unwrap();
        s
    }

    #[test]
    fn finds_the_boot_partition() {
        let c = card();
        assert_eq!(boot_partition(&c.get_ref()[..512]), Some((8192 * 512, (8192 + 16384) * 512)));
        let mut linux = c.get_ref()[..512].to_vec();
        linux[446 + 4] = 0x83;
        assert_eq!(boot_partition(&linux), None);
        assert_eq!(boot_partition(&[0u8; 512]), None);
    }

    #[test]
    fn writes_the_file_into_the_boot_partition() {
        let mut c = card();
        inject(&mut c, br#"{"format":1}"#).unwrap();
        assert_eq!(read_back(&mut c), r#"{"format":1}"#);
        // A second card from the same image, or Try again: the file is replaced, not added to.
        inject(&mut c, b"{}").unwrap();
        assert_eq!(read_back(&mut c), "{}");
    }

    #[test]
    fn refuses_a_card_without_a_boot_partition() {
        let mut blank = Cursor::new(vec![0u8; 4096]);
        assert_eq!(inject(&mut blank, b"{}"), Err(ErrorKind::BadImage));
    }

    fn wifi() -> WifiChoice {
        WifiChoice::new("Park home".into(), Some(Zeroizing::new("sunflower42".into())), false).unwrap()
    }

    #[test]
    fn builds_the_file_with_the_wifi_and_the_calendars() {
        let export = br#"{"format":1,"wifi":null,"people":[{"key":"p1","name":"Alex","color":"blue"}],
            "accounts":[{"provider":"ics","auth_type":"share_link","label":"Share links","secret":null,
            "sources":[{"name":"Club","remote_ref":"https://x/y.ics","person":"p1","enabled":true,"writable":false}]}]}"#;
        let file = build(Some(&wifi()), Some(export.as_slice())).unwrap().unwrap();
        let v: Value = serde_json::from_slice(&file).unwrap();
        assert_eq!(v["wifi"], json!({"ssid": "Park home", "password": "sunflower42", "hidden": false}));
        assert_eq!(v["people"][0]["name"], "Alex");
        assert_eq!(v["accounts"][0]["sources"][0]["remote_ref"], "https://x/y.ics");
    }

    #[test]
    fn builds_a_wifi_only_file_and_no_file_for_nothing() {
        let file = build(Some(&wifi()), None).unwrap().unwrap();
        let v: Value = serde_json::from_slice(&file).unwrap();
        assert_eq!(v["accounts"], json!([]));
        assert!(build(None, None).unwrap().is_none());
        assert!(build(None, Some(br#"{"format":1,"people":[],"accounts":[]}"#.as_slice())).unwrap().is_none());
    }

    #[test]
    fn refuses_an_export_it_cant_read() {
        assert_eq!(build(None, Some(b"not json".as_slice())), Err(ErrorKind::Failed));
        assert_eq!(build(None, Some(br#"{"format":2}"#.as_slice())), Err(ErrorKind::Failed));
    }
}
