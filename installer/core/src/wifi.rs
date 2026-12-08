//! Wi-Fi networks near the computer, for the wall's own "Connect to Wi-Fi" screen (page 18,
//! steps 8 to 12), and the network picked for the card.
//! - Mac: `system_profiler SPAirPortDataType -json`. macOS hides names unless the installer
//!   has location permission; hidden names are left out.
//! - Windows: `netsh wlan show networks mode=bssid`.
//! - Linux: `nmcli -t -f IN-USE,SSID,SIGNAL,SECURITY device wifi list`, as on the wall.
//!
//! Rows have the shape GET /api/wifi/networks gives on the wall. `connected` is always false:
//! the computer's connection isn't the wall's, and the screen won't let a connected row be picked.

use std::collections::HashMap;

use serde::Serialize;
use serde_json::Value;
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Network {
    pub ssid: String,
    pub bars: u8,
    pub secure: bool,
    pub connected: bool,
}

/// The network for the card. The password is wiped from memory when this is dropped, and
/// `Debug` never shows it.
#[derive(Clone, Zeroize, ZeroizeOnDrop)]
pub struct WifiChoice {
    pub ssid: String,
    pub password: Option<String>,
    pub hidden: bool,
}

impl std::fmt::Debug for WifiChoice {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("WifiChoice").field("ssid", &self.ssid).field("password", &self.password.as_ref().map(|_| "hidden")).finish()
    }
}

/// The plain reason a network can't be used, matching the backend's setup file check.
pub fn check_choice(ssid: &str, password: Option<&str>) -> Result<(), &'static str> {
    if ssid.trim().is_empty() || ssid.len() > 32 {
        return Err("A Wi-Fi name is 1 to 32 characters.");
    }
    if let Some(p) = password {
        if !(8..=63).contains(&p.chars().count()) {
            return Err("A Wi-Fi password is 8 to 63 characters.");
        }
    }
    Ok(())
}

impl WifiChoice {
    pub fn new(ssid: String, password: Option<Zeroizing<String>>, hidden: bool) -> Result<Self, &'static str> {
        let password = password.filter(|p| !p.is_empty());
        check_choice(&ssid, password.as_deref().map(String::as_str))?;
        Ok(Self { ssid, password: password.map(|p| p.as_str().to_string()), hidden })
    }
}

/// 0 to 100 signal as 1 to 4 bars, as backend/opencal/network.py does it.
pub fn bars(signal: u8) -> u8 {
    match signal {
        75..=u8::MAX => 4,
        50..=74 => 3,
        25..=49 => 2,
        _ => 1,
    }
}

/// dBm (about -30 to -90) as 0 to 100.
pub fn dbm_to_signal(dbm: i32) -> u8 {
    (2 * (dbm + 100)).clamp(0, 100) as u8
}

struct Row {
    ssid: String,
    signal: u8,
    secure: bool,
    current: bool,
}

/// One row per name, the strongest kept; the computer's own network first, then by signal.
fn finish(rows: Vec<Row>) -> Vec<Network> {
    let mut best: HashMap<String, Row> = HashMap::new();
    for r in rows {
        if r.ssid.is_empty() || r.ssid == "<redacted>" {
            continue;
        }
        match best.get_mut(&r.ssid) {
            Some(old) => {
                old.current |= r.current;
                if r.signal > old.signal {
                    old.signal = r.signal;
                    old.secure = r.secure;
                }
            }
            None => {
                best.insert(r.ssid.clone(), r);
            }
        }
    }
    let mut rows: Vec<Row> = best.into_values().collect();
    rows.sort_by(|a, b| {
        b.current.cmp(&a.current).then(b.signal.cmp(&a.signal)).then(a.ssid.to_lowercase().cmp(&b.ssid.to_lowercase()))
    });
    rows.into_iter().map(|r| Network { ssid: r.ssid, bars: bars(r.signal), secure: r.secure, connected: false }).collect()
}

/// One network from the Mac's CoreWLAN scan.
pub struct Scanned {
    /// None when macOS hides it: the installer has no Location permission.
    pub ssid: Option<String>,
    pub rssi_dbm: i32,
    pub secure: bool,
    pub current: bool,
}

/// Rows from a CoreWLAN scan, and how many names macOS hid.
pub fn from_corewlan(scan: Vec<Scanned>) -> (Vec<Network>, usize) {
    let hidden = scan.iter().filter(|s| s.ssid.is_none()).count();
    let rows = scan
        .into_iter()
        .filter_map(|s| Some(Row { ssid: s.ssid?, signal: dbm_to_signal(s.rssi_dbm), secure: s.secure, current: s.current }))
        .collect();
    (finish(rows), hidden)
}

/// nmcli's terse fields: split on ':' but not on '\:'.
fn split_terse(line: &str) -> Vec<String> {
    let mut out = vec![String::new()];
    let mut chars = line.chars();
    while let Some(c) = chars.next() {
        match c {
            '\\' => {
                if let Some(n) = chars.next() {
                    out.last_mut().unwrap().push(n);
                }
            }
            ':' => out.push(String::new()),
            _ => out.last_mut().unwrap().push(c),
        }
    }
    out
}

pub fn from_nmcli(text: &str) -> Vec<Network> {
    let rows = text
        .lines()
        .filter_map(|line| {
            let f = split_terse(line);
            if f.len() < 4 {
                return None;
            }
            Some(Row {
                ssid: f[1].clone(),
                signal: f[2].trim().parse().unwrap_or(0),
                secure: !matches!(f[3].trim(), "" | "--"),
                current: f[0].trim() == "*",
            })
        })
        .collect();
    finish(rows)
}

pub fn from_netsh(text: &str) -> Vec<Network> {
    let mut rows = Vec::new();
    let mut current: Option<Row> = None;
    for line in text.lines() {
        let Some((key, value)) = line.split_once(" : ") else { continue };
        let key = key.trim();
        let value = value.trim();
        if key.starts_with("SSID ") {
            rows.extend(current.take());
            current = Some(Row { ssid: value.to_string(), signal: 0, secure: true, current: false });
        } else if let Some(row) = current.as_mut() {
            if key == "Authentication" {
                row.secure = value != "Open";
            } else if key == "Signal" {
                let s: u8 = value.trim_end_matches('%').parse().unwrap_or(0);
                row.signal = row.signal.max(s.min(100));
            }
        }
    }
    rows.extend(current);
    finish(rows)
}

fn mac_row(n: &Value, current: bool) -> Option<Row> {
    let ssid = n.get("_name")?.as_str()?.to_string();
    let signal = n
        .get("spairport_signal_noise")
        .and_then(Value::as_str)
        .and_then(|s| s.split_whitespace().next())
        .and_then(|d| d.parse::<i32>().ok())
        .map(dbm_to_signal)
        .unwrap_or(0);
    let mode = n.get("spairport_security_mode").and_then(Value::as_str).unwrap_or("");
    Some(Row { ssid, signal, secure: !mode.is_empty() && !mode.ends_with("_none"), current })
}

pub fn from_system_profiler(json: &str) -> Vec<Network> {
    let Ok(root) = serde_json::from_str::<Value>(json) else { return Vec::new() };
    let mut rows = Vec::new();
    let sections = root.get("SPAirPortDataType").and_then(Value::as_array).cloned().unwrap_or_default();
    for section in &sections {
        let interfaces = section.get("spairport_airport_interfaces").and_then(Value::as_array).cloned().unwrap_or_default();
        for i in &interfaces {
            if let Some(n) = i.get("spairport_current_network_information") {
                rows.extend(mac_row(n, true));
            }
            if let Some(list) = i.get("spairport_airport_other_local_wireless_networks").and_then(Value::as_array) {
                rows.extend(list.iter().filter_map(|n| mac_row(n, false)));
            }
        }
    }
    finish(rows)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(list: &[Network]) -> Vec<&str> {
        list.iter().map(|n| n.ssid.as_str()).collect()
    }

    #[test]
    fn nmcli_rows_like_the_wall() {
        let text = "*:Park home:82:WPA2\n:Park home:40:WPA2\n:Library guest:20:\n:Café\\: upstairs:60:WPA1 WPA2\n::90:WPA2\n";
        let list = from_nmcli(text);
        assert_eq!(names(&list), ["Park home", "Café: upstairs", "Library guest"]);
        assert_eq!(list[0], Network { ssid: "Park home".into(), bars: 4, secure: true, connected: false });
        assert!(!list[2].secure);
        assert_eq!(list[2].bars, 1);
    }

    #[test]
    fn netsh_rows() {
        let text = "\nInterface name : Wi-Fi\nThere are 2 networks currently visible.\n\n\
SSID 1 : Park home\n    Network type            : Infrastructure\n    Authentication          : WPA2-Personal\n    Encryption              : CCMP\n    BSSID 1                 : aa:bb:cc:dd:ee:ff\n         Signal             : 52%\n    BSSID 2                 : aa:bb:cc:dd:ee:00\n         Signal             : 91%\n\n\
SSID 2 : Library guest\n    Network type            : Infrastructure\n    Authentication          : Open\n    Encryption              : None\n    BSSID 1                 : 11:22:33:44:55:66\n         Signal             : 30%\n\n\
SSID 3 : \n    Authentication          : WPA2-Personal\n";
        let list = from_netsh(text);
        assert_eq!(names(&list), ["Park home", "Library guest"]);
        assert_eq!(list[0].bars, 4);
        assert!(!list[1].secure);
        assert_eq!(list[1].bars, 2);
    }

    #[test]
    fn mac_rows_with_the_current_network_first() {
        let json = r#"{"SPAirPortDataType":[{"spairport_airport_interfaces":[{"_name":"en0",
          "spairport_current_network_information":{"_name":"Rivera family","spairport_signal_noise":"-70 dBm / -92 dBm","spairport_security_mode":"spairport_security_mode_wpa2_personal"},
          "spairport_airport_other_local_wireless_networks":[
            {"_name":"Park home","spairport_signal_noise":"-48 dBm / -90 dBm","spairport_security_mode":"spairport_security_mode_wpa3_transition"},
            {"_name":"Library guest","spairport_security_mode":"spairport_security_mode_none"},
            {"_name":"<redacted>","spairport_signal_noise":"-40 dBm / -90 dBm"}
          ]}]}]}"#;
        let list = from_system_profiler(json);
        assert_eq!(names(&list), ["Rivera family", "Park home", "Library guest"]);
        assert_eq!(list[1].bars, 4);
        assert!(!list[2].secure);
        assert!(list.iter().all(|n| !n.connected));
        assert!(from_system_profiler("{}").is_empty());
    }

    #[test]
    fn mac_corewlan_rows_and_hidden_names() {
        let scan = vec![
            Scanned { ssid: Some("Park home".into()), rssi_dbm: -70, secure: true, current: true },
            Scanned { ssid: Some("Library guest".into()), rssi_dbm: -45, secure: false, current: false },
            Scanned { ssid: Some("Park home".into()), rssi_dbm: -50, secure: true, current: false },
            Scanned { ssid: None, rssi_dbm: -40, secure: true, current: false },
        ];
        let (list, hidden) = from_corewlan(scan);
        assert_eq!(names(&list), ["Park home", "Library guest"]);
        assert_eq!(list[0].bars, 4, "the strongest of the same name");
        assert!(!list[1].secure);
        assert_eq!(hidden, 1);
        assert!(list.iter().all(|n| !n.connected));
    }

    #[test]
    fn signal_and_bars() {
        assert_eq!(dbm_to_signal(-50), 100);
        assert_eq!(dbm_to_signal(-75), 50);
        assert_eq!(dbm_to_signal(-120), 0);
        assert_eq!((bars(100), bars(75), bars(74), bars(50), bars(49), bars(25), bars(0)), (4, 4, 3, 3, 2, 2, 1));
    }

    #[test]
    fn a_choice_checks_its_password_and_never_shows_it() {
        let c = WifiChoice::new("Park home".into(), Some(Zeroizing::new("sunflower42".into())), false).unwrap();
        assert!(!format!("{c:?}").contains("sunflower42"));
        assert!(WifiChoice::new("Park home".into(), Some(Zeroizing::new("short".into())), false).is_err());
        assert!(WifiChoice::new("x".repeat(33), None, false).is_err());
        let open = WifiChoice::new("Library guest".into(), Some(Zeroizing::new(String::new())), false).unwrap();
        assert_eq!(open.password, None);
    }
}
