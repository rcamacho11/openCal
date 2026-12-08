//! Wi-Fi on a Mac. macOS hides Wi-Fi names from apps without Location permission, so the
//! installer asks for it (the Mac's own prompt, with the words in Info.plist) and then scans
//! through CoreWLAN. Nothing about the location is read or kept; only the names are used.
//! If the person says no, the list is empty and the Wi-Fi screen still lets them type a name.

use std::sync::mpsc;
use std::time::{Duration, Instant};

use objc2::rc::Retained;
use objc2_core_location::{CLAuthorizationStatus, CLLocationManager};
use objc2_core_wlan::{CWSecurity, CWWiFiClient};
use opencal_installer::wifi::{self, Network, Scanned};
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

/// Ask once, and wait up to two minutes for the answer.
fn ask(app: &AppHandle) {
    if status(app) != CLAuthorizationStatus::NotDetermined {
        return;
    }
    with_manager(app, |m| unsafe { m.requestWhenInUseAuthorization() });
    let until = Instant::now() + Duration::from_secs(120);
    while status(app) == CLAuthorizationStatus::NotDetermined && Instant::now() < until {
        std::thread::sleep(Duration::from_millis(300));
    }
}

/// The networks, and how many names macOS still hid.
pub fn scan(app: &AppHandle) -> Result<(Vec<Network>, usize), ErrorKind> {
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
    Ok(wifi::from_corewlan(scanned))
}
