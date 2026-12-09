//! The openCal installer window (issue #79, page 18 of the diagrams).
//!
//! Shows the Svelte screens from frontend/src/installer and answers their commands
//! (frontend/src/lib/installer.js, `createBridge`). The work is done by the tested core crate;
//! this file only connects it to the window:
//! - the sign-in helper: the openCal server in setup mode on 127.0.0.1, so the wall's own
//!   sign-in screens work unchanged. Its data is in a temporary folder, deleted on exit.
//! - the card writer: started with the computer's admin prompt, fed over a local socket.
//!
//! Secrets (the Wi-Fi password, the sign-ins) never go back to the page, to a log or to a
//! command line.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(target_os = "macos")]
mod mac_wifi;

use std::io::{BufReader, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use opencal_installer::link::{self, FromWriter, Phase};
use opencal_installer::release::{self, Release};
use opencal_installer::wifi::{self, Network, WifiChoice};
use opencal_installer::{cards, elevate, image, platform, setup, Error, ErrorKind};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use zeroize::Zeroizing;

const USER_AGENT: &str = "openCal-installer";

#[derive(Default)]
struct App {
    release: Mutex<Option<Release>>,
    wifi: Mutex<Option<WifiChoice>>,
    helper: Mutex<Option<Helper>>,
    cancel: Arc<AtomicBool>,
    writer: Mutex<Option<TcpStream>>,
}

struct Helper {
    child: Child,
    base: String,
    token: Zeroizing<String>,
    _data: tempfile::TempDir,
}

impl Drop for Helper {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn fail(kind: ErrorKind) -> Error {
    Error::new(kind)
}

// ------------------------------------------------------------------ the image

#[derive(Serialize)]
struct PickedImage {
    path: String,
    name: String,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum ImageChoice {
    Release { version: String },
    File { path: String },
}

fn http() -> ureq::Agent {
    ureq::AgentBuilder::new().user_agent(USER_AGENT).timeout_connect(Duration::from_secs(15)).build()
}

#[tauri::command]
async fn latest_release(app: State<'_, App>) -> Result<Release, Error> {
    let json = tauri::async_runtime::spawn_blocking(|| {
        http()
            .get(release::LATEST_URL)
            .set("Accept", "application/vnd.github+json")
            .call()
            .ok()?
            .into_string()
            .ok()
    })
    .await
    .ok()
    .flatten()
    .ok_or(fail(ErrorKind::DownloadFailed))?;
    let r = release::parse_release(&json).ok_or(fail(ErrorKind::DownloadFailed))?;
    *app.release.lock().unwrap() = Some(r.clone());
    Ok(r)
}

#[tauri::command]
async fn pick_image(window: tauri::Window) -> Result<Option<PickedImage>, Error> {
    use tauri_plugin_dialog::DialogExt;
    let (tx, rx) = std::sync::mpsc::channel();
    window.dialog().file().add_filter("openCal image", &["xz"]).pick_file(move |f| {
        let _ = tx.send(f);
    });
    let picked = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten()).await.ok().flatten();
    let Some(path) = picked.and_then(|p| p.into_path().ok()) else { return Ok(None) };
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
    if !release::image_file_name_ok(&name) {
        return Err(fail(ErrorKind::BadImage));
    }
    Ok(Some(PickedImage { path: path.to_string_lossy().into_owned(), name }))
}

/// Download the release's image to the cache, checking its SHA-256. Kept for a second card.
fn download(app: &AppHandle, r: &Release, cancel: &AtomicBool) -> Result<PathBuf, ErrorKind> {
    let dir = app.path().app_cache_dir().map_err(|_| ErrorKind::Failed)?;
    std::fs::create_dir_all(&dir).map_err(|_| ErrorKind::Failed)?;
    let file = dir.join(&r.image_name);
    if !release::allowed_url(&r.sha256_url) || !release::allowed_url(&r.image_url) {
        return Err(ErrorKind::DownloadFailed);
    }
    let agent = http();
    let sum_text = agent.get(&r.sha256_url).call().ok().and_then(|a| a.into_string().ok()).ok_or(ErrorKind::DownloadFailed)?;
    let want = release::parse_sha256(&sum_text, &r.image_name).ok_or(ErrorKind::DownloadFailed)?;
    if let Ok(f) = std::fs::File::open(&file) {
        if image::sha256_of(BufReader::new(f)).ok() == Some(want) {
            return Ok(file);
        }
    }
    let resp = agent.get(&r.image_url).call().map_err(|_| ErrorKind::DownloadFailed)?;
    // Redirects must stay on GitHub too.
    if !release::allowed_url(resp.get_url()) {
        return Err(ErrorKind::DownloadFailed);
    }
    let total = r.size;
    let part = file.with_extension("xz.part");
    let mut out = std::fs::File::create(&part).map_err(|_| ErrorKind::Failed)?;
    let mut body = resp.into_reader();
    let mut buf = vec![0u8; 1 << 20];
    let mut done = 0u64;
    let mut last = Instant::now();
    loop {
        if cancel.load(Ordering::Relaxed) {
            let _ = std::fs::remove_file(&part);
            return Err(ErrorKind::Cancelled);
        }
        let n = body.read(&mut buf).map_err(|_| ErrorKind::DownloadFailed)?;
        if n == 0 {
            break;
        }
        out.write_all(&buf[..n]).map_err(|_| ErrorKind::Failed)?;
        done += n as u64;
        if last.elapsed() > Duration::from_millis(250) {
            last = Instant::now();
            progress(app, Phase::Download, done, total);
        }
    }
    drop(out);
    let got = image::sha256_of(BufReader::new(std::fs::File::open(&part).map_err(|_| ErrorKind::Failed)?)).map_err(|_| ErrorKind::Failed)?;
    if got != want {
        let _ = std::fs::remove_file(&part);
        return Err(ErrorKind::DownloadFailed);
    }
    std::fs::rename(&part, &file).map_err(|_| ErrorKind::Failed)?;
    Ok(file)
}

// ------------------------------------------------------------------ cards and Wi-Fi

#[tauri::command]
async fn list_cards() -> Result<Vec<cards::Card>, Error> {
    tauri::async_runtime::spawn_blocking(platform::list_cards).await.map_err(|_| fail(ErrorKind::Failed))?.map_err(Error::from)
}

#[cfg(target_os = "macos")]
fn scan_here(app: &AppHandle) -> Result<Vec<Network>, ErrorKind> {
    mac_wifi::networks(app)
}

#[cfg(not(target_os = "macos"))]
fn scan_here(_: &AppHandle) -> Result<Vec<Network>, ErrorKind> {
    platform::scan_wifi()
}

#[tauri::command]
async fn scan_wifi(handle: AppHandle) -> Result<Vec<Network>, Error> {
    tauri::async_runtime::spawn_blocking(move || scan_here(&handle)).await.map_err(|_| fail(ErrorKind::Failed))?.map_err(Error::from)
}

#[cfg(target_os = "macos")]
fn check_here(app: &AppHandle, choice: &WifiChoice) -> Result<(), ErrorKind> {
    mac_wifi::check_password(app, choice)
}

#[cfg(not(target_os = "macos"))]
fn check_here(_: &AppHandle, choice: &WifiChoice) -> Result<(), ErrorKind> {
    platform::check_wifi_password(choice)
}

/// The network for the card, kept here once this computer has joined it with the password, so a
/// wrong password is caught now and not on the wall (issue #84). The page doesn't keep it.
#[tauri::command]
async fn set_wifi(handle: AppHandle, ssid: String, password: Option<String>, hidden: bool) -> Result<(), Error> {
    let password = password.map(Zeroizing::new);
    let choice = match WifiChoice::new(ssid.clone(), password, hidden) {
        Ok(c) => c,
        Err(_) if wifi::check_choice(&ssid, None).is_ok() => return Err(fail(ErrorKind::WrongPassword)),
        Err(_) => return Err(fail(ErrorKind::Failed)),
    };
    let checker = handle.clone();
    let choice = tauri::async_runtime::spawn_blocking(move || check_here(&checker, &choice).map(|_| choice))
        .await
        .map_err(|_| fail(ErrorKind::Failed))??;
    *handle.state::<App>().wifi.lock().unwrap() = Some(choice);
    Ok(())
}

#[tauri::command]
fn clear_wifi(app: State<'_, App>) {
    *app.wifi.lock().unwrap() = None;
}

// ------------------------------------------------------------------ the sign-in helper

#[derive(Serialize)]
struct HelperAddress {
    base: String,
}

/// How to start the openCal server: OPENCAL_BACKEND names a program (in development, a
/// Python with openCal installed, run with -m opencal), else the helper bundled with the app.
fn helper_command(app: &AppHandle) -> Option<Command> {
    if let Ok(python) = std::env::var("OPENCAL_BACKEND") {
        let mut c = Command::new(python);
        c.args(["-m", "opencal"]);
        return Some(c);
    }
    let name = if cfg!(windows) { "opencal-helper.exe" } else { "opencal-helper" };
    let path = app.path().resource_dir().ok()?.join("helper").join(name);
    path.exists().then(|| Command::new(path))
}

fn free_port() -> Option<u16> {
    TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).ok()?.local_addr().ok().map(|a| a.port())
}

fn wait_for(port: u16, child: &mut Child) -> bool {
    let until = Instant::now() + Duration::from_secs(30);
    while Instant::now() < until {
        if TcpStream::connect((Ipv4Addr::LOCALHOST, port)).is_ok() {
            return true;
        }
        if matches!(child.try_wait(), Ok(Some(_))) {
            return false;
        }
        std::thread::sleep(Duration::from_millis(150));
    }
    false
}

#[tauri::command]
async fn signin_helper(handle: AppHandle, app: State<'_, App>) -> Result<HelperAddress, Error> {
    if let Some(h) = app.helper.lock().unwrap().as_ref() {
        return Ok(HelperAddress { base: h.base.clone() });
    }
    let mut command = helper_command(&handle).ok_or(fail(ErrorKind::Failed))?;
    let helper = tauri::async_runtime::spawn_blocking(move || -> Option<Helper> {
        let data = tempfile::Builder::new().prefix("opencal-setup-").tempdir().ok()?;
        let port = free_port()?;
        let token = Zeroizing::new(link::new_token());
        let mut child = command
            .env("OPENCAL_DATA_DIR", data.path())
            .env("OPENCAL_HOST", "127.0.0.1")
            .env("OPENCAL_PORT", port.to_string())
            .env("OPENCAL_SETUP_TOKEN", token.as_str())
            .env_remove("OPENCAL_DB")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .ok()?;
        if !wait_for(port, &mut child) {
            let _ = child.kill();
            return None;
        }
        Some(Helper { child, base: format!("http://127.0.0.1:{port}"), token, _data: data })
    })
    .await
    .ok()
    .flatten()
    .ok_or(fail(ErrorKind::Failed))?;
    let base = helper.base.clone();
    *app.helper.lock().unwrap() = Some(helper);
    Ok(HelperAddress { base })
}

/// The sign-ins made on the calendar screens, straight from the helper (page 18, step 21).
fn export_signins(app: &App) -> Result<Option<Zeroizing<Vec<u8>>>, ErrorKind> {
    let guard = app.helper.lock().unwrap();
    let Some(h) = guard.as_ref() else { return Ok(None) };
    let resp = http()
        .get(&format!("{}/api/setup/export", h.base))
        .set("X-Setup-Token", h.token.as_str())
        .call()
        .map_err(|_| ErrorKind::Failed)?;
    let mut body = Zeroizing::new(Vec::new());
    resp.into_reader().take(link::MAX_SETUP as u64).read_to_end(&mut body).map_err(|_| ErrorKind::Failed)?;
    Ok(Some(body))
}

// ------------------------------------------------------------------ writing

#[derive(Clone, Serialize)]
struct Progress {
    phase: Phase,
    done: u64,
    total: u64,
}

fn progress(app: &AppHandle, phase: Phase, done: u64, total: u64) {
    let _ = app.emit("write-progress", Progress { phase, done, total });
}

/// Where the card writer program is: next to this one, as the bundle places it.
fn writer_path() -> Option<PathBuf> {
    let name = if cfg!(windows) { "opencal-card-writer.exe" } else { "opencal-card-writer" };
    let path = std::env::current_exe().ok()?.parent()?.join(name);
    path.exists().then_some(path)
}

/// A file only this user can read, for the writer's one-time token.
fn token_file(dir: &Path, token: &str) -> std::io::Result<PathBuf> {
    let path = dir.join("token");
    let mut o = std::fs::OpenOptions::new();
    o.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
    o.open(&path)?.write_all(token.as_bytes())?;
    Ok(path)
}

#[tauri::command]
async fn write_card(handle: AppHandle, card_id: String, image: ImageChoice) -> Result<(), Error> {
    let h = handle.clone();
    tauri::async_runtime::spawn_blocking(move || write_blocking(&h, card_id, image))
        .await
        .map_err(|_| fail(ErrorKind::Failed))?
        .map_err(Error::from)
}

fn write_blocking(handle: &AppHandle, card_id: String, choice: ImageChoice) -> Result<(), ErrorKind> {
    let app = handle.state::<App>();
    app.cancel.store(false, Ordering::Relaxed);

    // Checked here and again by the writer, with admin rights.
    if !cards::still_writable(&card_id, &platform::list_cards()?) {
        return Err(ErrorKind::NotACard);
    }
    let image = match choice {
        ImageChoice::File { path } => {
            let p = PathBuf::from(path);
            let ok = p.file_name().and_then(|n| n.to_str()).is_some_and(release::image_file_name_ok) && p.is_file();
            if !ok {
                return Err(ErrorKind::BadImage);
            }
            p
        }
        ImageChoice::Release { version } => {
            let r = app.release.lock().unwrap().clone().filter(|r| r.version == version).ok_or(ErrorKind::DownloadFailed)?;
            download(handle, &r, &app.cancel)?
        }
    };

    let file = {
        let wifi = app.wifi.lock().unwrap().clone();
        let export = export_signins(&app)?;
        setup::build(wifi.as_ref(), export.as_deref().map(|v| v.as_slice()))?
    };

    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).map_err(|_| ErrorKind::Failed)?;
    let port = listener.local_addr().map_err(|_| ErrorKind::Failed)?.port();
    let token = Zeroizing::new(link::new_token());
    let dir = tempfile::Builder::new().prefix("opencal-writer-").tempdir().map_err(|_| ErrorKind::Failed)?;
    let token_path = token_file(dir.path(), &token).map_err(|_| ErrorKind::Failed)?;

    let writer = writer_path().ok_or(ErrorKind::Failed)?;
    let args = elevate::writer_args(&card_id, &image, port, &token_path);
    let mut prompt = elevate::for_this_computer(&writer, &args).command().stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|_| ErrorKind::NotAllowed)?;

    // Wait for the writer to connect back; if the prompt ends first, the person said no.
    listener.set_nonblocking(true).map_err(|_| ErrorKind::Failed)?;
    let stream = loop {
        if let Ok((s, peer)) = listener.accept() {
            if peer.ip().is_loopback() {
                break s;
            }
        }
        if let Ok(Some(_)) = prompt.try_wait() {
            return Err(ErrorKind::NotAllowed);
        }
        if app.cancel.load(Ordering::Relaxed) {
            let _ = prompt.kill();
            return Err(ErrorKind::Cancelled);
        }
        std::thread::sleep(Duration::from_millis(100));
    };
    stream.set_nonblocking(false).map_err(|_| ErrorKind::Failed)?;
    let mut input = BufReader::new(stream.try_clone().map_err(|_| ErrorKind::Failed)?);
    match link::receive::<_, FromWriter>(&mut input) {
        Ok(Some(FromWriter::Hello { token: t })) if link::same_token(&t, &token) => {}
        _ => return Err(ErrorKind::Failed),
    }
    link::send_setup(&stream, file.as_deref().map(|v| v.as_slice())).map_err(|_| ErrorKind::Failed)?;
    drop(file);
    *app.writer.lock().unwrap() = stream.try_clone().ok();

    let result = loop {
        match link::receive::<_, FromWriter>(&mut input) {
            Ok(Some(FromWriter::Progress { phase, done, total })) => progress(handle, phase, done, total),
            Ok(Some(FromWriter::Done)) => break Ok(()),
            Ok(Some(FromWriter::Failed { kind })) => break Err(kind),
            Ok(Some(FromWriter::Hello { .. })) => {}
            Ok(None) | Err(_) => break Err(ErrorKind::Failed),
        }
    };
    *app.writer.lock().unwrap() = None;
    let _ = prompt.wait();
    result
}

#[tauri::command]
fn cancel_write(app: State<'_, App>) {
    app.cancel.store(true, Ordering::Relaxed);
    if let Some(s) = app.writer.lock().unwrap().as_ref() {
        let _ = link::send(s, &link::ToWriter::Cancel);
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(App::default())
        .setup(|app| {
            // Development check of the Mac's Wi-Fi permission: prints counts only, never names.
            #[cfg(all(debug_assertions, target_os = "macos"))]
            if std::env::var_os("OPENCAL_CHECK_WIFI").is_some() {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    match mac_wifi::scan(&handle) {
                        Ok(scan) => {
                            let hidden = scan.iter().filter(|s| s.ssid.is_none()).count();
                            println!("wifi check: {} named networks, {hidden} hidden", scan.len() - hidden)
                        }
                        Err(e) => println!("wifi check: {e:?}"),
                    }
                    handle.exit(0);
                });
            }
            let _ = app;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            latest_release,
            pick_image,
            list_cards,
            scan_wifi,
            set_wifi,
            clear_wifi,
            signin_helper,
            write_card,
            cancel_write
        ])
        .build(tauri::generate_context!())
        .expect("the installer window")
        .run(|handle, event| {
            if let tauri::RunEvent::Exit = event {
                // Stops the helper and deletes its sign-ins.
                handle.state::<App>().helper.lock().unwrap().take();
            }
        });
}
