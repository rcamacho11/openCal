//! Which disks may be written: removable cards only, never the computer's own disks (page 18,
//! steps 6 and 7). Each computer's disk tool is read by a plain function, so the rules are tested
//! here with real answers instead of real disks:
//! - Mac: `diskutil info -plist <disk>` for each disk `diskutil list -plist external physical`
//!   names, and `diskutil info -plist /` for the disk the computer started from.
//! - Linux: `lsblk -J -b -o NAME,SIZE,RM,HOTPLUG,TRAN,TYPE,MODEL,VENDOR,MOUNTPOINTS`.
//! - Windows: `Get-Disk` as JSON (see `WINDOWS_QUERY`).
//!
//! A disk is left out when in any doubt. Cards under 7 GB are listed but can't be picked.

use serde::Serialize;
use serde_json::Value;

/// An "8 GB" card holds about 7.9 billion bytes, so anything under 7 billion is too small.
pub const MIN_BYTES: u64 = 7_000_000_000;

/// Mount points that mean a disk holds the running system.
const SYSTEM_MOUNTS: [&str; 6] = ["/", "/boot", "/boot/efi", "/boot/firmware", "/usr", "/home"];

pub const WINDOWS_QUERY: &str = "Get-Disk | Select-Object Number,FriendlyName,Size,@{n='BusType';e={\"$($_.BusType)\"}},IsBoot,IsSystem | ConvertTo-Json";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Card {
    /// What the writer opens: /dev/disk4, /dev/sdb, \\.\PhysicalDrive2.
    pub id: String,
    pub name: String,
    pub size: u64,
    /// "in a USB card reader" or "in the built-in reader".
    pub reader: String,
    pub too_small: bool,
}

fn card(id: String, name: &str, size: u64, usb: bool) -> Card {
    let name = name.trim();
    Card {
        id,
        name: if name.is_empty() { "SD card".to_string() } else { name.to_string() },
        size,
        reader: if usb { "in a USB card reader" } else { "in the built-in reader" }.to_string(),
        too_small: size < MIN_BYTES,
    }
}

fn as_u64(v: &Value) -> Option<u64> {
    v.as_u64().or_else(|| v.as_str().and_then(|s| s.trim().parse().ok()))
}

fn as_bool(v: &Value) -> bool {
    match v {
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_u64() == Some(1),
        Value::String(s) => s == "1" || s.eq_ignore_ascii_case("true"),
        _ => false,
    }
}

// ---------------------------------------------------------------- Linux

fn mounts(dev: &Value) -> Vec<String> {
    let mut out = Vec::new();
    if let Some(list) = dev.get("mountpoints").and_then(Value::as_array) {
        out.extend(list.iter().filter_map(|m| m.as_str().map(String::from)));
    }
    if let Some(m) = dev.get("mountpoint").and_then(Value::as_str) {
        out.push(m.to_string());
    }
    if let Some(children) = dev.get("children").and_then(Value::as_array) {
        for c in children {
            out.extend(mounts(c));
        }
    }
    out
}

/// Cards from `lsblk -J -b -o NAME,SIZE,RM,HOTPLUG,TRAN,TYPE,MODEL,VENDOR,MOUNTPOINTS`.
pub fn from_lsblk(json: &str) -> Vec<Card> {
    let Ok(root) = serde_json::from_str::<Value>(json) else { return Vec::new() };
    let Some(devices) = root.get("blockdevices").and_then(Value::as_array) else { return Vec::new() };
    let mut cards = Vec::new();
    for d in devices {
        let name = d.get("name").and_then(Value::as_str).unwrap_or("");
        if d.get("type").and_then(Value::as_str) != Some("disk") || name.is_empty() || name.contains('/') {
            continue;
        }
        let tran = d.get("tran").and_then(Value::as_str).unwrap_or("");
        let removable = as_bool(d.get("rm").unwrap_or(&Value::Null)) || as_bool(d.get("hotplug").unwrap_or(&Value::Null));
        let usb = tran == "usb";
        // Linux calls a built-in SD slot not removable, though its card is. A disk the system
        // runs from is still left out below, by its mounts.
        let builtin_reader = (tran == "mmc" || (tran.is_empty() && name.starts_with("mmcblk")))
            && !name.contains("boot")
            && !name.contains("rpmb");
        if !((usb && removable) || builtin_reader) {
            continue;
        }
        if mounts(d).iter().any(|m| SYSTEM_MOUNTS.contains(&m.as_str()) || m == "[SWAP]") {
            continue;
        }
        let Some(size) = d.get("size").and_then(as_u64).filter(|s| *s > 0) else { continue };
        let vendor = d.get("vendor").and_then(Value::as_str).unwrap_or("").trim();
        let model = d.get("model").and_then(Value::as_str).unwrap_or("").trim();
        let label = format!("{vendor} {model}");
        cards.push(card(format!("/dev/{name}"), &label, size, usb));
    }
    cards
}

// ---------------------------------------------------------------- Mac

fn dict(bytes: &[u8]) -> Option<plist::Dictionary> {
    plist::Value::from_reader(std::io::Cursor::new(bytes)).ok()?.into_dictionary()
}

fn flag(d: &plist::Dictionary, key: &str) -> Option<bool> {
    d.get(key).and_then(plist::Value::as_boolean)
}

fn text<'a>(d: &'a plist::Dictionary, key: &str) -> &'a str {
    d.get(key).and_then(plist::Value::as_string).unwrap_or("")
}

/// The whole disks in `diskutil list -plist external physical`.
pub fn mac_whole_disks(list_plist: &[u8]) -> Vec<String> {
    let Some(d) = dict(list_plist) else { return Vec::new() };
    d.get("WholeDisks")
        .and_then(plist::Value::as_array)
        .map(|a| a.iter().filter_map(|v| v.as_string().map(String::from)).collect())
        .unwrap_or_default()
}

/// The disk the Mac started from, from `diskutil info -plist /`.
pub fn mac_boot_disk(info_plist: &[u8]) -> Option<String> {
    let d = dict(info_plist)?;
    let parent = text(&d, "ParentWholeDisk");
    (!parent.is_empty()).then(|| parent.to_string())
}

/// A card from `diskutil info -plist diskN`, or None if it isn't a removable physical card.
pub fn from_diskutil_info(info_plist: &[u8], boot_disk: Option<&str>) -> Option<Card> {
    let d = dict(info_plist)?;
    let id = text(&d, "DeviceIdentifier");
    // diskN only: diskNsM is a partition.
    if !id.starts_with("disk") || id[4..].is_empty() || !id[4..].bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    if Some(id) == boot_disk || flag(&d, "WholeDisk") != Some(true) {
        return None;
    }
    if flag(&d, "Internal") != Some(false) || text(&d, "VirtualOrPhysical") == "Virtual" {
        return None;
    }
    let bus = text(&d, "BusProtocol");
    let removable = flag(&d, "RemovableMedia") == Some(true) || flag(&d, "Removable") == Some(true) || flag(&d, "Ejectable") == Some(true);
    let usb = bus == "USB";
    if !removable || !(usb || bus == "Secure Digital") {
        return None;
    }
    let size = d.get("TotalSize").or_else(|| d.get("Size")).and_then(plist::Value::as_unsigned_integer)?;
    Some(card(format!("/dev/{id}"), text(&d, "MediaName"), size, usb))
}

// ---------------------------------------------------------------- Windows

/// Cards from `WINDOWS_QUERY`. PowerShell gives an object for one disk and a list for more.
pub fn from_windows(json: &str) -> Vec<Card> {
    let Ok(root) = serde_json::from_str::<Value>(json) else { return Vec::new() };
    let disks = match root {
        Value::Array(a) => a,
        Value::Object(_) => vec![root],
        _ => return Vec::new(),
    };
    let mut cards = Vec::new();
    for d in &disks {
        let bus = d.get("BusType").and_then(Value::as_str).unwrap_or("");
        if !matches!(bus, "USB" | "SD" | "MMC") {
            continue;
        }
        if as_bool(d.get("IsBoot").unwrap_or(&Value::Bool(true))) || as_bool(d.get("IsSystem").unwrap_or(&Value::Bool(true))) {
            continue;
        }
        let (Some(number), Some(size)) = (d.get("Number").and_then(as_u64), d.get("Size").and_then(as_u64)) else { continue };
        let name = d.get("FriendlyName").and_then(Value::as_str).unwrap_or("");
        cards.push(card(format!(r"\\.\PhysicalDrive{number}"), name, size, bus == "USB"));
    }
    cards
}

/// Whether `id` is still one of the cards just listed, and big enough. Checked again right
/// before writing, since a card can be swapped while the screens are open.
pub fn still_writable(id: &str, now: &[Card]) -> bool {
    now.iter().any(|c| c.id == id && !c.too_small)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Real `diskutil` output from a Mac with a microSD card in a USB reader.
    #[test]
    fn a_real_mac_with_an_sd_card() {
        let list = include_bytes!("../tests/fixtures/mac-list-external.plist");
        let root = include_bytes!("../tests/fixtures/mac-info-root.plist");
        let info = include_bytes!("../tests/fixtures/mac-info-sd-card.plist");
        assert_eq!(mac_whole_disks(list), ["disk4"]);
        let boot = mac_boot_disk(root);
        assert_eq!(boot.as_deref(), Some("disk3"));
        let card = from_diskutil_info(info, boot.as_deref()).unwrap();
        assert_eq!(card.id, "/dev/disk4");
        assert_eq!(card.name, "Micro SD/M2");
        assert_eq!(card.size, 7_948_206_080);
        assert_eq!(card.reader, "in a USB card reader");
        assert!(!card.too_small);
        // The same card can never be taken for the Mac's own disk.
        assert!(from_diskutil_info(info, Some("disk4")).is_none());
    }

    const LSBLK: &str = r#"{"blockdevices":[
      {"name":"nvme0n1","size":512110190592,"rm":false,"hotplug":false,"tran":"nvme","type":"disk","model":"Samsung SSD","vendor":null,
       "mountpoints":[null],"children":[{"name":"nvme0n1p2","size":1,"rm":false,"hotplug":false,"tran":null,"type":"part","mountpoints":["/"]}]},
      {"name":"sdb","size":31914983424,"rm":true,"hotplug":true,"tran":"usb","type":"disk","model":"Ultra","vendor":"SanDisk ",
       "mountpoints":[null],"children":[{"name":"sdb1","size":1,"rm":true,"hotplug":true,"tran":null,"type":"part","mountpoints":["/media/me/bootfs"]}]},
      {"name":"mmcblk0","size":15931539456,"rm":false,"hotplug":false,"tran":null,"type":"disk","model":null,"vendor":null,"mountpoints":[null]},
      {"name":"sdc","size":"3965190144","rm":"1","hotplug":"1","tran":"usb","type":"disk","model":"DataTraveler","vendor":"Kingston","mountpoints":[null]},
      {"name":"sdd","size":64000000000,"rm":true,"hotplug":true,"tran":"usb","type":"disk","model":"Live USB","vendor":"",
       "children":[{"name":"sdd1","type":"part","mountpoint":"/"}]},
      {"name":"mmcblk0boot0","size":4194304,"rm":false,"hotplug":false,"tran":null,"type":"disk","model":null,"vendor":null},
      {"name":"loop0","size":100,"rm":false,"hotplug":false,"tran":null,"type":"loop"},
      {"name":"sde","size":0,"rm":true,"hotplug":true,"tran":"usb","type":"disk","model":"Empty reader","vendor":""}
    ]}"#;

    #[test]
    fn linux_lists_removable_cards_only() {
        let cards = from_lsblk(LSBLK);
        let ids: Vec<_> = cards.iter().map(|c| c.id.as_str()).collect();
        // Not the internal SSD, not a stick running the system, not a loop, not an empty reader.
        assert_eq!(ids, ["/dev/sdb", "/dev/mmcblk0", "/dev/sdc"]);
        assert_eq!(cards[0].name, "SanDisk Ultra");
        assert_eq!(cards[0].reader, "in a USB card reader");
        assert_eq!(cards[1].reader, "in the built-in reader");
        assert_eq!(cards[1].name, "SD card");
        assert!(!cards[0].too_small && cards[2].too_small);
    }

    #[test]
    fn linux_with_bad_output_lists_nothing() {
        assert!(from_lsblk("").is_empty());
        assert!(from_lsblk(r#"{"other":[]}"#).is_empty());
    }

    fn info(pairs: &[(&str, plist::Value)]) -> Vec<u8> {
        let mut d = plist::Dictionary::new();
        for (k, v) in pairs {
            d.insert((*k).to_string(), v.clone());
        }
        let mut out = Vec::new();
        plist::Value::Dictionary(d).to_writer_xml(&mut out).unwrap();
        out
    }

    fn sd(id: &str) -> Vec<(&'static str, plist::Value)> {
        vec![
            ("DeviceIdentifier", id.into()),
            ("MediaName", "SanDisk Ultra".into()),
            ("TotalSize", plist::Value::Integer(31_914_983_424u64.into())),
            ("WholeDisk", true.into()),
            ("Internal", false.into()),
            ("RemovableMedia", true.into()),
            ("BusProtocol", "USB".into()),
            ("VirtualOrPhysical", "Physical".into()),
        ]
    }

    #[test]
    fn mac_takes_an_external_card() {
        let c = from_diskutil_info(&info(&sd("disk4")), Some("disk0")).unwrap();
        assert_eq!(c, Card { id: "/dev/disk4".into(), name: "SanDisk Ultra".into(), size: 31_914_983_424,
                             reader: "in a USB card reader".into(), too_small: false });
        let mut builtin = sd("disk5");
        builtin[6] = ("BusProtocol", "Secure Digital".into());
        assert_eq!(from_diskutil_info(&info(&builtin), None).unwrap().reader, "in the built-in reader");
    }

    #[test]
    fn mac_never_takes_the_computers_own_disks() {
        let mut internal = sd("disk0");
        internal[4] = ("Internal", true.into());
        assert!(from_diskutil_info(&info(&internal), None).is_none());
        assert!(from_diskutil_info(&info(&sd("disk4")), Some("disk4")).is_none(), "the boot disk");
        let mut virtual_disk = sd("disk6");
        virtual_disk[7] = ("VirtualOrPhysical", "Virtual".into());
        assert!(from_diskutil_info(&info(&virtual_disk), None).is_none());
        let mut ssd = sd("disk7");
        ssd[6] = ("BusProtocol", "Thunderbolt".into());
        assert!(from_diskutil_info(&info(&ssd), None).is_none(), "an external SSD isn't a card");
        let mut fixed = sd("disk8");
        fixed[5] = ("RemovableMedia", false.into());
        assert!(from_diskutil_info(&info(&fixed), None).is_none());
        let mut partition = sd("disk4s1");
        partition[3] = ("WholeDisk", false.into());
        assert!(from_diskutil_info(&info(&partition), None).is_none());
        let missing: Vec<_> = sd("disk9").into_iter().filter(|(k, _)| *k != "Internal").collect();
        assert!(from_diskutil_info(&info(&missing), None).is_none(), "unknown means no");
        assert!(from_diskutil_info(b"not a plist", None).is_none());
    }

    #[test]
    fn mac_reads_the_disk_list_and_the_boot_disk() {
        let list = info(&[("WholeDisks", plist::Value::Array(vec!["disk4".into(), "disk5".into()]))]);
        assert_eq!(mac_whole_disks(&list), ["disk4", "disk5"]);
        assert_eq!(mac_boot_disk(&info(&[("ParentWholeDisk", "disk3".into())])), Some("disk3".into()));
        assert_eq!(mac_boot_disk(b""), None);
    }

    #[test]
    fn windows_lists_usb_and_sd_but_not_boot_or_system_disks() {
        let json = r#"[
          {"Number":0,"FriendlyName":"NVMe SSD","Size":512110190592,"BusType":"NVMe","IsBoot":true,"IsSystem":true},
          {"Number":2,"FriendlyName":"SDXC Card","Size":63864569856,"BusType":"SD","IsBoot":false,"IsSystem":false},
          {"Number":3,"FriendlyName":"Generic USB","Size":31914983424,"BusType":"USB","IsBoot":false,"IsSystem":false},
          {"Number":4,"FriendlyName":"Windows To Go","Size":64000000000,"BusType":"USB","IsBoot":true,"IsSystem":false},
          {"Number":5,"FriendlyName":"No flags","Size":64000000000,"BusType":"USB"}
        ]"#;
        let ids: Vec<_> = from_windows(json).into_iter().map(|c| (c.id, c.reader)).collect();
        assert_eq!(ids, [
            (r"\\.\PhysicalDrive2".to_string(), "in the built-in reader".to_string()),
            (r"\\.\PhysicalDrive3".to_string(), "in a USB card reader".to_string()),
        ]);
    }

    #[test]
    fn windows_with_one_disk_gives_an_object() {
        let json = r#"{"Number":2,"FriendlyName":"SDXC Card","Size":63864569856,"BusType":"SD","IsBoot":false,"IsSystem":false}"#;
        assert_eq!(from_windows(json).len(), 1);
        assert!(from_windows("").is_empty());
    }

    #[test]
    fn checks_the_card_again_before_writing() {
        let cards = from_lsblk(LSBLK);
        assert!(still_writable("/dev/sdb", &cards));
        assert!(!still_writable("/dev/sdc", &cards), "too small");
        assert!(!still_writable("/dev/nvme0n1", &cards));
        assert!(!still_writable("/dev/sdb", &[]), "taken out");
    }
}
