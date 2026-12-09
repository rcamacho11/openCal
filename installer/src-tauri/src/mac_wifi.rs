//! Wi-Fi on a Mac. macOS hides Wi-Fi names from apps without Location permission, so the
//! installer asks for it (the Mac's own prompt, with the words in Info.plist) and then scans
//! through CoreWLAN. Nothing about the location is read or kept; only the names are used.
//! If the person says no, every name is hidden: the scan is `LocationOff`, the Wi-Fi screen says
//! how to allow it, and still lets them type a name.

use std::sync::mpsc;
use std::time::Duration;

use objc2::rc::Retained;
use objc2_core_location::{CLAuthorizationStatus, CLLocationManager};
use objc2_core_wlan::{CWSecurity, CWWiFiClient};
use objc2_foundation::NSString;
use opencal_installer::wifi::{self, Join, Joined, Network, Scanned, WifiChoice};
use opencal_installer::ErrorKind;
use tauri::AppHandle;

thread_local! {
    // Kept for the life of the app: the prompt goes away if its manager does. Main thread only.
    static MANAGER: std::cell::RefCell<Option<Retained<CLLocationManager>>> = const { std::cell::RefCell::new(None) };
}

/// Run `f` with the app's location manager, on the main thread as CoreLocation wants.
fn with_manager<T: Send + 'static>(app: &AppHandle, f: impl FnOnce(&CLLocationManager) -> T + Send + 'static) -> Option<T> {
    let (tx, rx) = mpsc::channel();
    app.run_on_main_thread(move || {
        MANAGER.with(|m| {
            let manager = m.borrow_mut().get_or_insert_with(|| unsafe { CLLocationManager::new() }).clone();
            let _ = tx.send(f(&manager));
        });
    })
    .ok()?;
    rx.recv_timeout(Duration::from_secs(5)).ok()
}

fn status(app: &AppHandle) -> CLAuthorizationStatus {
    with_manager(app, |m| unsafe { m.authorizationStatus() }).unwrap_or(CLAuthorizationStatus::Denied)
}

/// Ask once, and wait a little for the answer (`wifi::wait_for_location`).
fn ask(app: &AppHandle) {
    if status(app) != CLAuthorizationStatus::NotDetermined {
        return;
    }
    with_manager(app, |m| unsafe { m.requestWhenInUseAuthorization() });
    wifi::wait_for_location(|| status(app) == CLAuthorizationStatus::NotDetermined, std::thread::sleep);
}

/// What CoreWLAN found, names and all, with the ones macOS hid.
pub fn scan(app: &AppHandle) -> Result<Vec<Scanned>, ErrorKind> {
    ask(app);
    let scanned = unsafe {
        let iface = CWWiFiClient::sharedWiFiClient().interface().ok_or(ErrorKind::Failed)?;
        let current = iface.ssid().map(|s| s.to_string());
        let found = iface.scanForNetworksWithName_error(None).map_err(|_| ErrorKind::Failed)?;
        found
            .to_vec()
            .into_iter()
            .map(|n| {
                let ssid = n.ssid().map(|s| s.to_string());
                Scanned {
                    current: ssid.is_some() && ssid == current,
                    ssid,
                    rssi_dbm: n.rssiValue() as i32,
                    secure: !n.supportsSecurity(CWSecurity::None),
                }
            })
            .collect::<Vec<_>>()
    };
    Ok(scanned)
}

/// The networks to list, or `LocationOff` when macOS hid every name.
pub fn networks(app: &AppHandle) -> Result<Vec<Network>, ErrorKind> {
    wifi::mac_networks(scan(app)?)
}

/// Joins a network for a moment to check its password, then lets the Mac go back.
struct MacJoin;

impl Join for MacJoin {
    fn current(&mut self) -> Option<String> {
        unsafe { CWWiFiClient::sharedWiFiClient().interface()?.ssid().map(|s| s.to_string()) }
    }

    fn join(&mut self, choice: &WifiChoice) -> Joined {
        unsafe {
            let Some(iface) = CWWiFiClient::sharedWiFiClient().interface() else { return Joined::NoWifi };
            let name = NSString::from_str(&choice.ssid);
            let Ok(found) = iface.scanForNetworksWithName_includeHidden_error(Some(&name), choice.hidden) else {
                return Joined::Failed;
            };
            let Some(network) = found.to_vec().into_iter().find(|n| n.ssid().is_some_and(|s| s.to_string() == choice.ssid))
            else {
                return Joined::NotFound;
            };
            let password = choice.password.as_deref().map(NSString::from_str);
            let result = iface.associateToNetwork_password_error(&network, password.as_deref());
            wifi::corewlan_joined(result.err().map(|e| e.code()))
        }
    }

    fn forget_tried(&mut self) {
        // CoreWLAN's association isn't saved as a known network, so there's nothing to forget.
    }

    fn rejoin(&mut self, _previous: &str) {
        // The Mac's own network's password is in its keychain, out of the installer's reach. Turning
        // Wi-Fi off and on makes macOS join its known network again by itself (issue #84).
        unsafe {
            if let Some(iface) = CWWiFiClient::sharedWiFiClient().interface() {
                let _ = iface.setPower_error(false);
                std::thread::sleep(Duration::from_secs(1));
                let _ = iface.setPower_error(true);
            }
        }
    }

    fn pause(&mut self, d: Duration) {
        std::thread::sleep(d);
    }
}

/// Checks the Wi-Fi password by joining the network from this Mac.
pub fn check_password(app: &AppHandle, choice: &WifiChoice) -> Result<(), ErrorKind> {
    ask(app);
    wifi::check_password(&mut MacJoin, choice)
}
