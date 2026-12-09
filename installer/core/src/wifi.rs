//! Wi-Fi networks near the computer, for the wall's own "Connect to Wi-Fi" screen (page 18,
//! steps 8 to 12), and the network picked for the card.
//! - Mac: CoreWLAN (`installer/src-tauri/src/mac_wifi.rs`, read by `mac_networks`), or
//!   `system_profiler SPAirPortDataType -json` without a window. macOS hides names unless the
//!   installer has Location permission; with every name hidden the scan is `LocationOff`.
//! - Windows: `netsh wlan show networks mode=bssid`. Windows 11 needs Location too.
//! - Linux: `nmcli -t -f IN-USE,SSID,SIGNAL,SECURITY device wifi list`, as on the wall, falling
//!   back to the last scan when NetworkManager won't scan again.
//!
//! Rows have the shape GET /api/wifi/networks gives on the wall. `connected` is always false:
//! the computer's connection isn't the wall's, and the screen won't let a connected row be picked.

use std::collections::HashMap;
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

use crate::ErrorKind;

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

/// What a computer's Wi-Fi tool printed, and whether it said it worked.
pub struct Output {
    pub ok: bool,
    pub text: String,
}

/// Runs the Wi-Fi tool with these arguments. None when it can't be started.
pub trait Run: Fn(&[&str]) -> Option<Output> {}
impl<F: Fn(&[&str]) -> Option<Output>> Run for F {}

const NMCLI_LIST: [&str; 7] = ["-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "device", "wifi", "list", "--rescan"];

/// Linux: a fresh `nmcli` scan, or NetworkManager's last one when it won't scan again just now
/// (right after another scan, or for a session it doesn't let start one).
pub fn scan_nmcli(run: impl Run) -> Result<Vec<Network>, ErrorKind> {
    let out = run(&[&NMCLI_LIST[..], &["yes"]].concat())
        .filter(|o| o.ok)
        .or_else(|| run(&[&NMCLI_LIST[..], &["no"]].concat()).filter(|o| o.ok))
        .ok_or(ErrorKind::Failed)?;
    Ok(from_nmcli(&out.text))
}

/// Windows 11 lists no networks until apps may use Location, and says so with a link to its
/// Location settings. The link reads the same in every language.
fn netsh_needs_location(text: &str) -> bool {
    text.contains("ms-settings:privacy-location") || text.to_lowercase().contains("location permission")
}

/// Windows: `netsh`'s list of networks.
pub fn scan_netsh(run: impl Run) -> Result<Vec<Network>, ErrorKind> {
    let out = run(&["wlan", "show", "networks", "mode=bssid"]).ok_or(ErrorKind::Failed)?;
    if netsh_needs_location(&out.text) {
        return Err(ErrorKind::LocationOff);
    }
    if !out.ok {
        return Err(ErrorKind::Failed);
    }
    Ok(from_netsh(&out.text))
}

/// Mac: the rows from a CoreWLAN scan. When macOS hid every name, the installer has no
/// Location permission, and the person is told how to give it instead of seeing a blank list.
pub fn mac_networks(scan: Vec<Scanned>) -> Result<Vec<Network>, ErrorKind> {
    match from_corewlan(scan) {
        (list, hidden) if list.is_empty() && hidden > 0 => Err(ErrorKind::LocationOff),
        (list, _) => Ok(list),
    }
}

// ------------------------------------------------------------ checking the password

/// How joining a network from this computer went.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Joined {
    Yes,
    WrongPassword,
    NotFound,
    /// This computer has no Wi-Fi to try with, so the wall checks on first boot.
    NoWifi,
    Failed,
}

/// Each computer's way to join a network for a moment and go back.
pub trait Join {
    /// The network the computer is on now, if any.
    fn current(&mut self) -> Option<String>;
    /// Join the chosen network with its password, and say how it went.
    fn join(&mut self, choice: &WifiChoice) -> Joined;
    /// Forget the network tried, so the computer doesn't keep it.
    fn forget_tried(&mut self);
    /// Start joining the network the computer was on before.
    fn rejoin(&mut self, previous: &str);
    /// Wait a moment (a real sleep; tests count it instead).
    fn pause(&mut self, d: Duration);
}

/// How long the computer is given to get back on its own network after the check.
pub const BACK_WAIT: Duration = Duration::from_secs(30);
pub const BACK_STEP: Duration = Duration::from_secs(1);

/// Checks the password by joining the network from this computer, then puts the computer back on
/// its own network and waits until it is there (issue #84). An open network has no password to
/// check, and a computer without Wi-Fi can't check it, so the wall checks on first boot as before.
pub fn check_password(join: &mut impl Join, choice: &WifiChoice) -> Result<(), ErrorKind> {
    if choice.password.is_none() {
        return Ok(());
    }
    let previous = join.current();
    let joined = join.join(choice);
    join.forget_tried();
    if let Some(previous) = previous.as_deref() {
        if join.current().as_deref() != Some(previous) && !go_back(join, previous) {
            return Err(ErrorKind::NotBack);
        }
    }
    match joined {
        Joined::Yes | Joined::NoWifi => Ok(()),
        Joined::WrongPassword => Err(ErrorKind::WrongPassword),
        Joined::NotFound => Err(ErrorKind::NetworkGone),
        Joined::Failed => Err(ErrorKind::Failed),
    }
}

/// Starts joining `previous` again and waits, up to `BACK_WAIT`, until the computer is on it.
fn go_back(join: &mut impl Join, previous: &str) -> bool {
    join.rejoin(previous);
    let mut waited = Duration::ZERO;
    while join.current().as_deref() != Some(previous) {
        if waited + BACK_STEP > BACK_WAIT {
            return false;
        }
        join.pause(BACK_STEP);
        waited += BACK_STEP;
    }
    true
}

/// How `nmcli connection up` went, from its exit code and what it printed.
pub fn nmcli_joined(code: i32, text: &str) -> Joined {
    let text = text.to_lowercase();
    match code {
        0 => Joined::Yes,
        8 => Joined::NoWifi,
        10 => Joined::NotFound,
        _ if text.contains("could not be found") || text.contains("no network with ssid") => Joined::NotFound,
        _ if ["secret", "password", "psk", "802-1x", "supplicant"].iter().any(|w| text.contains(w)) => Joined::WrongPassword,
        _ => Joined::Failed,
    }
}

/// How CoreWLAN's `associateToNetwork` went, from its error code (None when it worked). A wrong
/// password shows as a bad key, a failed handshake, or a handshake that never finished.
pub fn corewlan_joined(code: Option<isize>) -> Joined {
    match code {
        None => Joined::Yes,
        // EAPOL, timeout, challenge failure, invalid PMK, supplicant timeout.
        Some(1 | -3905 | -3912 | -3924 | -3925) => Joined::WrongPassword,
        Some(_) => Joined::Failed,
    }
}

/// What `netsh wlan show interfaces` says about the network being joined.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NetshState {
    Connected,
    Trying,
    Off,
}

fn netsh_field<'a>(text: &'a str, name: &str) -> Option<&'a str> {
    text.lines().find_map(|line| {
        let (key, value) = line.split_once(" : ")?;
        (key.trim() == name).then(|| value.trim())
    })
}

/// netsh shows the SSID line only while joining or joined. "State" is English only; on other
/// languages an SSID that stays put counts as joined (the caller looks more than once).
pub fn netsh_state(text: &str, ssid: &str) -> NetshState {
    if netsh_field(text, "SSID") != Some(ssid) {
        return NetshState::Off;
    }
    match netsh_field(text, "State") {
        Some("connected") | None => NetshState::Connected,
        Some("disconnected") => NetshState::Off,
        Some(_) => NetshState::Trying,
    }
}

/// The network `netsh wlan show interfaces` says the computer is on.
pub fn netsh_ssid(text: &str) -> Option<String> {
    netsh_field(text, "SSID").filter(|s| !s.is_empty()).map(str::to_string)
}

/// The name of the profile made for the check, removed afterwards.
pub const CHECK_PROFILE: &str = "opencal-check";

fn xml_escape(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;")
}

/// A Windows Wi-Fi profile for the check. It holds the password, so it is wiped when dropped.
pub fn netsh_profile(choice: &WifiChoice) -> Zeroizing<String> {
    let security = match &choice.password {
        Some(p) => format!(
            "<authEncryption><authentication>WPA2PSK</authentication><encryption>AES</encryption>\
<useOneX>false</useOneX></authEncryption><sharedKey><keyType>passPhrase</keyType>\
<protected>false</protected><keyMaterial>{}</keyMaterial></sharedKey>",
            *Zeroizing::new(xml_escape(p))
        ),
        None => "<authEncryption><authentication>open</authentication><encryption>none</encryption>\
<useOneX>false</useOneX></authEncryption>"
            .to_string(),
    };
    let security = Zeroizing::new(security);
    Zeroizing::new(format!(
        "<?xml version=\"1.0\"?>\n<WLANProfile xmlns=\"http://www.microsoft.com/networking/WLAN/profile/v1\">\
<name>{CHECK_PROFILE}</name><SSIDConfig><SSID><name>{}</name></SSID><nonBroadcast>{}</nonBroadcast></SSIDConfig>\
<connectionType>ESS</connectionType><connectionMode>manual</connectionMode><MSM><security>{}</security></MSM>\
</WLANProfile>",
        xml_escape(&choice.ssid),
        choice.hidden,
        *security
    ))
}

/// How long the Mac's Location prompt is waited for before the scan goes ahead anyway. An answer
/// given later counts at the next Look again.
pub const LOCATION_WAIT: Duration = Duration::from_secs(20);
/// How often the answer is checked.
pub const LOCATION_STEP: Duration = Duration::from_millis(300);

/// Waits while the Location prompt is unanswered, for at most `LOCATION_WAIT`. True if it was
/// answered.
pub fn wait_for_location(mut undecided: impl FnMut() -> bool, mut sleep: impl FnMut(Duration)) -> bool {
    let mut waited = Duration::ZERO;
    while undecided() {
        if waited + LOCATION_STEP > LOCATION_WAIT {
            return false;
        }
        sleep(LOCATION_STEP);
        waited += LOCATION_STEP;
    }
    true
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

    /// A fake Wi-Fi tool: answers each call from the list in turn, and keeps what it was sent.
    fn tool(answers: Vec<Option<(bool, &'static str)>>) -> (impl Run, std::rc::Rc<std::cell::RefCell<Vec<Vec<String>>>>) {
        let calls = std::rc::Rc::new(std::cell::RefCell::new(Vec::new()));
        let seen = calls.clone();
        let answers = std::cell::RefCell::new(answers.into_iter());
        let run = move |args: &[&str]| {
            seen.borrow_mut().push(args.iter().map(|a| a.to_string()).collect());
            answers.borrow_mut().next().flatten().map(|(ok, text)| Output { ok, text: text.to_string() })
        };
        (run, calls)
    }

    const NMCLI_ROWS: &str = "*:Park home:82:WPA2\n:Library guest:20:\n";

    #[test]
    fn nmcli_scans_afresh() {
        let (run, calls) = tool(vec![Some((true, NMCLI_ROWS))]);
        assert_eq!(names(&scan_nmcli(run).unwrap()), ["Park home", "Library guest"]);
        assert_eq!(calls.borrow()[0].last().unwrap(), "yes");
    }

    /// Issue #84: NetworkManager refuses a new scan right after one, or from a session it
    /// doesn't trust to scan, and the whole list was lost.
    #[test]
    fn nmcli_uses_the_last_scan_when_a_new_one_is_refused() {
        let refused = (false, "Error: Scanning not allowed immediately following previous scan.");
        let (run, calls) = tool(vec![Some(refused), Some((true, NMCLI_ROWS))]);
        assert_eq!(names(&scan_nmcli(run).unwrap()), ["Park home", "Library guest"]);
        assert_eq!(calls.borrow()[1].last().unwrap(), "no");
    }

    #[test]
    fn nmcli_failing_twice_or_missing_is_failed() {
        let (run, _) = tool(vec![Some((false, "")), Some((false, ""))]);
        assert_eq!(scan_nmcli(run), Err(ErrorKind::Failed));
        let (run, _) = tool(vec![None, None]);
        assert_eq!(scan_nmcli(run), Err(ErrorKind::Failed));
    }

    /// What Windows 11 24H2 prints when apps may not use Location. The URI isn't translated.
    const NETSH_NO_LOCATION: &str = "Network shell commands need location permission to access WLAN information. \
Turn on Location services on the Location page in Privacy & security settings.\r\n\r\n\
Here is the URI for the Location page in the Settings app:\r\nms-settings:privacy-location\r\n";

    /// Issue #84: on Windows 11 netsh lists nothing without Location, and the list was blank.
    #[test]
    fn netsh_without_location_says_so() {
        let (run, _) = tool(vec![Some((false, NETSH_NO_LOCATION))]);
        assert_eq!(scan_netsh(run), Err(ErrorKind::LocationOff));
        let (run, _) = tool(vec![Some((true, NETSH_NO_LOCATION))]);
        assert_eq!(scan_netsh(run), Err(ErrorKind::LocationOff));
    }

    #[test]
    fn netsh_lists_networks_or_fails() {
        let (run, _) = tool(vec![Some((true, "SSID 1 : Park home\r\n    Authentication : WPA2-Personal\r\n         Signal : 80%\r\n"))]);
        assert_eq!(names(&scan_netsh(run).unwrap()), ["Park home"]);
        let (run, _) = tool(vec![Some((false, "The Wireless AutoConfig Service (wlansvc) is not running."))]);
        assert_eq!(scan_netsh(run), Err(ErrorKind::Failed));
    }

    /// Issue #84: a Mac without Location permission hides every name, and the list was blank.
    #[test]
    fn mac_with_every_name_hidden_says_so() {
        let scan = vec![
            Scanned { ssid: None, rssi_dbm: -40, secure: true, current: false },
            Scanned { ssid: None, rssi_dbm: -60, secure: false, current: false },
        ];
        assert_eq!(mac_networks(scan), Err(ErrorKind::LocationOff));
    }

    #[test]
    fn mac_with_names_or_nothing_in_range_lists_them() {
        let scan = vec![Scanned { ssid: Some("Park home".into()), rssi_dbm: -50, secure: true, current: false }];
        assert_eq!(names(&mac_networks(scan).unwrap()), ["Park home"]);
        assert_eq!(mac_networks(Vec::new()), Ok(Vec::new()));
    }

    // ---------------------------------------------------------- checking the password

    /// A fake computer: it is on `on`, and joining answers `answer`. Going back works after
    /// `back_after` pauses, or never (None). It keeps what it was asked.
    struct FakeJoin {
        on: Option<String>,
        answer: Joined,
        back_after: Option<usize>,
        going_back_to: Option<String>,
        paused: Duration,
        log: Vec<String>,
    }

    impl FakeJoin {
        fn new(on: Option<&str>, answer: Joined) -> Self {
            Self { on: on.map(str::to_string), answer, back_after: Some(0), going_back_to: None, paused: Duration::ZERO, log: Vec::new() }
        }
    }

    impl Join for FakeJoin {
        fn current(&mut self) -> Option<String> {
            self.on.clone()
        }
        fn join(&mut self, choice: &WifiChoice) -> Joined {
            self.log.push(format!("join {}", choice.ssid));
            // Trying a network takes the computer off its own, whatever the answer.
            self.on = (self.answer == Joined::Yes).then(|| choice.ssid.clone());
            self.answer
        }
        fn forget_tried(&mut self) {
            self.log.push("forget".into());
        }
        fn rejoin(&mut self, previous: &str) {
            self.log.push(format!("rejoin {previous}"));
            self.going_back_to = Some(previous.to_string());
            if self.back_after == Some(0) {
                self.on = self.going_back_to.clone();
            }
        }
        fn pause(&mut self, d: Duration) {
            self.paused += d;
            if let Some(n) = self.back_after.as_mut() {
                *n = n.saturating_sub(1);
                if *n == 0 {
                    self.on = self.going_back_to.clone();
                }
            }
        }
    }

    fn choice(ssid: &str, password: Option<&str>) -> WifiChoice {
        WifiChoice::new(ssid.into(), password.map(|p| Zeroizing::new(p.to_string())), false).unwrap()
    }

    #[test]
    fn the_right_password_is_kept_and_the_computer_goes_back() {
        let mut j = FakeJoin::new(Some("Office"), Joined::Yes);
        assert_eq!(check_password(&mut j, &choice("Park home", Some("sunflower42"))), Ok(()));
        assert_eq!(j.log, ["join Park home", "forget", "rejoin Office"]);
        assert_eq!(j.on.as_deref(), Some("Office"));
    }

    #[test]
    fn the_right_password_on_the_computers_own_network_stays_on_it() {
        let mut j = FakeJoin::new(Some("Park home"), Joined::Yes);
        assert_eq!(check_password(&mut j, &choice("Park home", Some("sunflower42"))), Ok(()));
        assert_eq!(j.log, ["join Park home", "forget"]);
    }

    /// Issue #84: the installer kept any password, and the wall found out on first boot.
    #[test]
    fn a_wrong_password_is_refused_and_the_computer_goes_back() {
        let mut j = FakeJoin::new(Some("Park home"), Joined::WrongPassword);
        assert_eq!(check_password(&mut j, &choice("Park home", Some("wrongpass1"))), Err(ErrorKind::WrongPassword));
        assert_eq!(j.log, ["join Park home", "forget", "rejoin Park home"]);
        assert_eq!(j.on.as_deref(), Some("Park home"));
    }

    /// Issue #84: after a wrong password the Mac stayed off its own Wi-Fi, so the Proton sign-in
    /// that came next couldn't reach Proton. The check now waits until the computer is back.
    #[test]
    fn the_check_waits_until_the_computer_is_back() {
        let mut j = FakeJoin::new(Some("Park home"), Joined::WrongPassword);
        j.back_after = Some(5);
        assert_eq!(check_password(&mut j, &choice("Park home", Some("wrongpass1"))), Err(ErrorKind::WrongPassword));
        assert_eq!(j.on.as_deref(), Some("Park home"));
        assert_eq!(j.paused, BACK_STEP * 5);
    }

    #[test]
    fn a_computer_that_never_gets_back_says_so() {
        let mut j = FakeJoin::new(Some("Park home"), Joined::Yes);
        j.back_after = None;
        assert_eq!(check_password(&mut j, &choice("Other", Some("sunflower42"))), Err(ErrorKind::NotBack));
        assert!(j.paused <= BACK_WAIT, "waited {:?}", j.paused);
    }

    #[test]
    fn a_network_out_of_range_is_refused() {
        let mut j = FakeJoin::new(None, Joined::NotFound);
        assert_eq!(check_password(&mut j, &choice("Gone", Some("sunflower42"))), Err(ErrorKind::NetworkGone));
        assert_eq!(j.log, ["join Gone", "forget"], "nothing to go back to");
    }

    #[test]
    fn a_join_that_fails_for_another_reason_is_refused() {
        let mut j = FakeJoin::new(None, Joined::Failed);
        assert_eq!(check_password(&mut j, &choice("Park home", Some("sunflower42"))), Err(ErrorKind::Failed));
    }

    #[test]
    fn a_computer_without_wifi_leaves_the_check_to_the_wall() {
        let mut j = FakeJoin::new(None, Joined::NoWifi);
        assert_eq!(check_password(&mut j, &choice("Park home", Some("sunflower42"))), Ok(()));
    }

    #[test]
    fn an_open_network_has_no_password_to_check() {
        let mut j = FakeJoin::new(Some("Office"), Joined::WrongPassword);
        assert_eq!(check_password(&mut j, &choice("Library guest", None)), Ok(()));
        assert!(j.log.is_empty(), "the computer's Wi-Fi was left alone");
    }

    #[test]
    fn nmcli_answers() {
        assert_eq!(nmcli_joined(0, "Connection successfully activated"), Joined::Yes);
        assert_eq!(
            nmcli_joined(4, "Error: Connection activation failed: Secrets were required, but not provided."),
            Joined::WrongPassword
        );
        assert_eq!(nmcli_joined(4, "Error: Connection activation failed: (7) Secrets were required"), Joined::WrongPassword);
        assert_eq!(nmcli_joined(4, "Error: 802-1X supplicant failed"), Joined::WrongPassword);
        assert_eq!(nmcli_joined(10, "Error: No network with SSID 'Gone' found."), Joined::NotFound);
        assert_eq!(nmcli_joined(4, "Error: Connection activation failed: The Wi-Fi network could not be found"), Joined::NotFound);
        assert_eq!(nmcli_joined(8, "Error: NetworkManager is not running."), Joined::NoWifi);
        assert_eq!(nmcli_joined(4, "Error: Connection activation failed: IP configuration could not be reserved"), Joined::Failed);
    }

    #[test]
    fn corewlan_answers() {
        assert_eq!(corewlan_joined(None), Joined::Yes);
        for wrong in [-3924, -3912, -3925, -3905, 1] {
            assert_eq!(corewlan_joined(Some(wrong)), Joined::WrongPassword, "code {wrong}");
        }
        assert_eq!(corewlan_joined(Some(-3930)), Joined::Failed);
    }

    const NETSH_ON: &str = "\r\nThere is 1 interface on the system:\r\n\r\n    Name                   : Wi-Fi\r\n    State                  : connected\r\n    SSID                   : Park home\r\n    BSSID                  : aa:bb:cc:dd:ee:ff\r\n    Profile                : opencal-check\r\n";
    const NETSH_TRYING: &str = "    Name                   : Wi-Fi\r\n    State                  : authenticating\r\n    SSID                   : Park home\r\n";
    const NETSH_OFF: &str = "    Name                   : Wi-Fi\r\n    State                  : disconnected\r\n";

    #[test]
    fn netsh_says_where_it_is() {
        assert_eq!(netsh_state(NETSH_ON, "Park home"), NetshState::Connected);
        assert_eq!(netsh_state(NETSH_ON, "Office"), NetshState::Off);
        assert_eq!(netsh_state(NETSH_TRYING, "Park home"), NetshState::Trying);
        assert_eq!(netsh_state(NETSH_OFF, "Park home"), NetshState::Off);
        assert_eq!(netsh_ssid(NETSH_ON).as_deref(), Some("Park home"));
        assert_eq!(netsh_ssid(NETSH_OFF), None);
    }

    #[test]
    fn a_windows_profile_holds_the_network_with_xml_escaped() {
        let c = WifiChoice::new("Tom & Jo's <home>".into(), Some(Zeroizing::new("p\"w&<d>12".into())), true).unwrap();
        let xml = netsh_profile(&c);
        assert!(xml.contains("<name>opencal-check</name>"));
        assert!(xml.contains("<name>Tom &amp; Jo&apos;s &lt;home&gt;</name>"));
        assert!(xml.contains("<keyMaterial>p&quot;w&amp;&lt;d&gt;12</keyMaterial>"));
        assert!(xml.contains("<nonBroadcast>true</nonBroadcast>"));
        assert!(xml.contains("<authentication>WPA2PSK</authentication>"));
    }

    /// Issue #84: when macOS never shows the Location prompt (as for an app without the Location
    /// entitlement), the installer waited two minutes and the Wi-Fi list looked stuck.
    #[test]
    fn an_unanswered_location_prompt_is_waited_for_briefly() {
        let mut waited = Duration::ZERO;
        assert!(!wait_for_location(|| true, |d| waited += d));
        assert!(waited <= Duration::from_secs(20), "waited {waited:?}");
    }

    #[test]
    fn an_answered_location_prompt_stops_the_wait() {
        let mut checks = 0;
        let mut sleeps = 0;
        assert!(wait_for_location(|| { checks += 1; checks < 3 }, |_| sleeps += 1));
        assert_eq!(sleeps, 2);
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
