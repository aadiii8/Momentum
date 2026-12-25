#![windows_subsystem = "windows"]
use momentum::{alerts, policy};
use momentum::{consent, directory, enable, now, open, Result, Row, Tracker};
use rusqlite::{params, Connection};
use std::{path::Path, sync::Mutex, time::Duration};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, State,
};
use windows_sys::Win32::{
    Foundation::CloseHandle,
    System::{
        SystemInformation::GetTickCount,
        Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION},
    },
    UI::{
        Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO},
        WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId},
    },
};

mod account;
mod icons;
mod observe;
struct Store(Mutex<Connection>);
fn foreground(timeout: u32, policy: &policy::Policy) -> (Option<String>, u32) {
    unsafe {
        let mut input = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        if GetLastInputInfo(&mut input) == 0 {
            return (None, 0);
        }
        let idle = GetTickCount().wrapping_sub(input.dwTime);
        if idle >= timeout {
            return (None, idle);
        }
        let window = GetForegroundWindow();
        if window.is_null() {
            return (None, idle);
        }
        (process_name(window, policy), idle)
    }
}

fn process_name(
    window: windows_sys::Win32::Foundation::HWND,
    policy: &policy::Policy,
) -> Option<String> {
    unsafe {
        let mut pid = 0;
        GetWindowThreadProcessId(window, &mut pid);
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return None;
        }
        let mut path = [0u16; 2048];
        let mut size = path.len() as u32;
        let ok = QueryFullProcessImageNameW(process, 0, path.as_mut_ptr(), &mut size);
        CloseHandle(process);
        if ok == 0 {
            return None;
        }
        let path = String::from_utf16_lossy(&path[..size as usize]);
        let name = Path::new(&path)
            .file_stem()
            .map(|s| s.to_string_lossy().to_lowercase());
        if let Some(n) = name.as_ref().filter(|n| !policy.excluded("app", n)) {
            icons::remember(n, Path::new(&path));
        }
        name.filter(|s| !matches!(s.as_str(), "lockapp" | "logonui" | "screensaver"))
    }
}

#[tauri::command]
fn observations(
    store: State<Store>,
    start: i64,
    end: i64,
) -> std::result::Result<Vec<momentum::signals::Signal>, String> {
    let db = store.0.lock().map_err(error)?;
    momentum::signals::read(&db, start, end).map_err(error)
}

fn register() -> Result<()> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    let exe = std::env::current_exe()?;
    let host = exe.with_file_name("bridge.exe");
    let id = std::fs::read_to_string(exe.with_file_name("brave-id.txt"))?;
    let id = id.trim();
    if option_env!("MOMENTUM_BROWSER_ID").is_some_and(|expected| id != expected) {
        return Err("Unexpected extension identity".into());
    }
    if id.len() != 32 || !id.bytes().all(|c| (b'a'..=b'p').contains(&c)) || !host.is_file() {
        return Err("Invalid extension setup".into());
    }
    let manifest = directory().join("local.momentum.tracker.json");
    std::fs::write(
        &manifest,
        serde_json::to_vec(&serde_json::json!({
            "name":"local.momentum.tracker", "description":"Momentum local desktop tracking",
            "path":host,"type":"stdio","allowed_origins":[format!("chrome-extension://{id}/")]
        }))?,
    )?;
    let (owner, _) =
        RegKey::predef(HKEY_CURRENT_USER).create_subkey(r"Software\MomentumDesktop")?;
    owner.set_value(
        "HostDirectory",
        &exe.parent()
            .ok_or("Missing installation directory")?
            .to_string_lossy()
            .to_string(),
    )?;
    for vendor in [r"BraveSoftware\Brave-Browser", r"Google\Chrome"] {
        let (key, _) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(format!(
            r"Software\{vendor}\NativeMessagingHosts\local.momentum.tracker"
        ))?;
        key.set_value("", &manifest.to_string_lossy().to_string())?;
    }
    Ok(())
}

fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}
#[tauri::command]
fn tracking(
    store: State<Store>,
    enabled: Option<bool>,
) -> std::result::Result<serde_json::Value, String> {
    let db = store.0.lock().map_err(error)?;
    if let Some(value) = enabled {
        enable(&db, value).map_err(error)?;
    }
    let last: i64 = db
        .query_row("SELECT heartbeat FROM preferences WHERE id=1", [], |r| {
            r.get(0)
        })
        .map_err(error)?;
    Ok(
        serde_json::json!({"enabled":consent(&db).map_err(error)?.0,"paired":(0..20000).contains(&(now()-last))}),
    )
}

#[tauri::command]
fn usage(store: State<Store>, start: i64, end: i64) -> std::result::Result<Vec<Row>, String> {
    let db = store.0.lock().map_err(error)?;
    momentum::display_rows(&db, start, end, now()).map_err(error)
}

#[tauri::command]
fn classify(
    store: State<Store>,
    source: String,
    name: String,
    project: String,
) -> std::result::Result<(), String> {
    if !policy::valid_name(&source, &name)
        || project.len() > 128
        || project.chars().any(char::is_control)
    {
        return Err("Invalid rule".into());
    }
    let db = store.0.lock().map_err(error)?;
    if project.is_empty() {
        db.execute(
            "DELETE FROM rules WHERE source=? AND name=?",
            params![source, name],
        )
        .map_err(error)?;
    } else {
        db.execute(
            "INSERT OR REPLACE INTO rules VALUES(?,?,?)",
            params![source, name, project],
        )
        .map_err(error)?;
    }
    Ok(())
}

// Fixed messages only. Never record names, paths, URLs or arguments.
fn log_failure(code: &'static str) {
    use std::{
        fs,
        io::Write,
        sync::atomic::{AtomicI64, Ordering},
    };
    static LAST: AtomicI64 = AtomicI64::new(0);
    let at = now();
    if at.saturating_sub(LAST.load(Ordering::Relaxed)) < 60000 {
        return;
    }
    LAST.store(at, Ordering::Relaxed);
    let path = directory().join("errors.log");
    let _ = fs::create_dir_all(directory());
    let append = fs::metadata(&path).map_or(true, |m| m.len() < 65536);
    if let Ok(mut file) = fs::OpenOptions::new()
        .create(true)
        .write(true)
        .append(append)
        .truncate(!append)
        .open(path)
    {
        let _ = writeln!(file, "{at} {code}");
    }
}

fn show(app: &tauri::AppHandle) {
    let w = match app.get_webview_window("main") {
        Some(w) => w,
        None => {
            let config = &app.config().app.windows[0];
            let built = tauri::WebviewWindowBuilder::from_config(app, config).and_then(|b| {
                b.on_navigation(|url| {
                    matches!(url.scheme(), "http" | "https")
                        && url.host_str() == Some("tauri.localhost")
                        && url.port().is_none()
                })
                .build()
            });
            match built {
                Ok(w) => w,
                Err(_) => {
                    log_failure("window-init");
                    return;
                }
            }
        }
    };
    let _ = w.show();
    let _ = w.unminimize();
    let _ = w.set_focus();
}

// React requests teardown only after any timer transaction or countdown has finished.
#[tauri::command]
async fn release_window(window: tauri::WebviewWindow) {
    if window.label() == "main" && matches!(window.is_visible(), Ok(false)) {
        let _ = window.destroy();
    }
}

fn startup(enable: bool) -> Result<()> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    let (key, _) = RegKey::predef(HKEY_CURRENT_USER)
        .create_subkey(r"Software\Microsoft\Windows\CurrentVersion\Run")?;
    write_startup(&key, &std::env::current_exe()?, enable)
}

fn write_startup(key: &winreg::RegKey, executable: &Path, enable: bool) -> Result<()> {
    if enable {
        key.set_value(
            "MomentumDesktop",
            &format!(r#""{}" --startup"#, executable.display()),
        )?;
    } else if let Err(e) = key.delete_value("MomentumDesktop") {
        if e.kind() != std::io::ErrorKind::NotFound {
            return Err(e.into());
        }
    }
    Ok(())
}

#[tauri::command]
fn options(
    store: State<Store>,
    change: Option<policy::Policy>,
) -> std::result::Result<policy::Policy, String> {
    let mut db = store.0.lock().map_err(error)?;
    if let Some(p) = change {
        let tx = db
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(error)?;
        let previous = policy::read(&tx).map_err(error)?;
        policy::store(&tx, &p).map_err(error)?;
        if p.startup != previous.startup {
            startup(p.startup).map_err(error)?;
        }
        if let Err(e) = tx.commit() {
            if p.startup != previous.startup {
                let _ = startup(previous.startup);
            }
            return Err(error(e));
        }
    }
    policy::read(&db).map_err(error)
}

#[tauri::command]
fn save_backup(app: tauri::AppHandle, store: State<Store>) -> std::result::Result<String, String> {
    use std::io::Write;
    let text = {
        let mut db = store.0.lock().map_err(error)?;
        policy::backup(&mut db).map_err(error)?
    };
    let file = app
        .path()
        .download_dir()
        .map_err(error)?
        .join(format!("momentum-desktop-{}.json", now()));
    let mut out = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&file)
        .map_err(error)?;
    out.write_all(text.as_bytes()).map_err(error)?;
    out.sync_all().map_err(error)?;
    Ok(file.display().to_string())
}

#[tauri::command]
fn import_report(
    store: State<Store>,
    text: String,
    apply: bool,
) -> std::result::Result<usize, String> {
    let mut db = store.0.lock().map_err(error)?;
    policy::restore(&mut db, &text, apply).map_err(error)
}

#[tauri::command]
fn plan(store: State<Store>, request: serde_json::Value) -> std::result::Result<serde_json::Value,String> {
    let mut db = store.0.lock().map_err(error)?;
    momentum::planner::execute(&mut db, &request).map_err(error)
}

#[tauri::command]
fn tracking_time() -> i64 {
    now()
}

fn main() {
    let built = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if !args.iter().any(|a| a == "--startup") {
                show(app)
            }
        }))
        .invoke_handler(tauri::generate_handler![
            account::google_login,
            account::google_configured,
            tracking_time,
            plan,
            release_window,
            icons::app_icons,
            tracking,
            usage,
            observations,
            classify,
            options,
            save_backup,
            import_report
        ])
        .setup(|app| {
            let db = open()?;
            let initial = policy::read(&db)?;
            policy::prune(&db, &initial, now())?;
            app.manage(Store(Mutex::new(db)));
            if !std::env::args().any(|a| a == "--startup")
                && (!initial.tray || std::env::args().any(|a| a == "--show"))
            {
                show(app.handle());
            }
            if initial.startup {
                let _ = startup(true);
            }
            if register().is_err() {
                log_failure("native-host-registration");
            }
            let open_item = MenuItem::with_id(app, "show", "Open momentum", true, None::<&str>)?;
            let pause =
                MenuItem::with_id(app, "pause", "Pause automatic tracking", true, None::<&str>)?;
            let resume = MenuItem::with_id(
                app,
                "resume",
                "Resume automatic tracking",
                true,
                None::<&str>,
            )?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open_item, &pause, &resume, &quit])?;
            let tray = TrayIconBuilder::new()
                .icon(tauri::include_image!("tray.png"))
                .tooltip("momentum")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| {
                    if matches!(
                        event,
                        TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        }
                    ) {
                        show(tray.app_handle())
                    }
                })
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => show(app),
                    "quit" => app.exit(0),
                    "pause" | "resume" => {
                        let _ = tracking(app.state(), Some(event.id().as_ref() == "resume"));
                    }
                    _ => (),
                })
                .build(app)?;
            let handle = app.handle().clone();
            let worker = std::thread::spawn(move || {
                monitor(handle, pause, resume, tray);
            });
            observe::wake_on_switch(worker.thread().clone());
            Ok(())
        })
        .on_window_event(|w, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = w.hide();
                if let Some(view) = w.app_handle().get_webview_window("main") {
                    let _ = view.eval("window.dispatchEvent(new Event('momentum-tray'))");
                }
            }
        })
        .build(tauri::generate_context!());
    match built {
        Ok(app) => app.run(|_, event| {
            if let tauri::RunEvent::ExitRequested {
                code: None, api, ..
            } = event
            {
                api.prevent_exit();
            }
        }),
        Err(_) => log_failure("startup"),
    }
}

fn monitor(
    handle: tauri::AppHandle,
    pause: MenuItem<tauri::Wry>,
    resume: MenuItem<tauri::Wry>,
    tray: tauri::tray::TrayIcon<tauri::Wry>,
) {
    let store = handle.state::<Store>();
    let mut tracker = Tracker::default();
    let mut secondary = momentum::signals::Monitor::default();
    let mut media = observe::Media::default();
    let mut clock_changes = momentum::clock::Changes::default();
    let mut last_scan = 0;
    let mut reminders = alerts::Monitor::default();
    let mut next_prune = 0;
    let mut previous = None;
    let mut cached: Option<(i64, policy::Policy)> = None;
    loop {
        let mut status = None;
        let mut delay = 1000;
        let settings = store.0.lock().ok().and_then(|db| {
            let state = consent(&db).ok()?;
            if cached.as_ref().map(|c| c.0) != Some(state.1) {
                cached = Some((state.1, policy::read(&db).ok()?));
            }
            Some(state)
        });
        if let (Some((_, p)), Some((consented, generation))) = (&cached, settings) {
            status = Some((consented, p.private));
            let enabled = consented && !p.private && observe::unlocked();
            let (app, idle) = if enabled {
                foreground(p.idle * 1000, &p)
            } else {
                (None, 0)
            };
            let active = app.as_ref().is_some_and(|name| !p.excluded("app", name));
            let at = now();
            if !enabled {
                delay = 3000
            } else if idle >= p.idle * 1000 {
                delay = 2000
            }
            let scan = !(0..2900).contains(&(at - last_scan));
            let mut signals = momentum::signals::Sample::new();
            if enabled && scan {
                if idle >= p.idle * 1000 {
                    signals.insert(("idle".into(), String::new()));
                } else if active {
                    signals = observe::visible(&p);
                    // A second window of the same app can still host a distinct browser tab.
                }
                signals.extend(media.playing(&p));
            }
            if let Ok(mut db) = store.0.lock() {
                if consent(&db).ok() != Some((consented, generation)) {
                    continue;
                }
                let result = (|| -> Result<()> {
                    let tx =
                        db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
                    clock_changes.observe(&tx, at, momentum::wall_time(), enabled)?;
                    tracker.observe(&tx, at, app, idle, p, consented, generation)?;
                    if !enabled {
                        secondary = Default::default();
                    } else if scan {
                        last_scan = at;
                        let browser_visible = signals.iter().any(|(k, n)| {
                            matches!(k.as_str(), "visible" | "split")
                                && matches!(n.as_str(), "brave" | "chrome" | "msedge")
                        });
                        // visible() already excludes the foreground HWND. Another
                        // window of the same browser can occupy a second monitor.
                        let mut stmt = tx.prepare(
                            "SELECT kind,name FROM browser_hints WHERE seen BETWEEN ? AND ?",
                        )?;
                        let hints = stmt.query_map(params![at - 11000, at], |r| {
                            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
                        })?;
                        for hint in hints {
                            let (kind, site) = hint?;
                            if !p.excluded("site", &site)
                                && (kind != "window-site" || browser_visible)
                            {
                                signals.insert((kind, site));
                            }
                        }
                        secondary.sample(&tx, at, generation, signals)?;
                    }
                    tx.commit()?;
                    Ok(())
                })();
                if result.is_err() {
                    log_failure("tracking-checkpoint");
                    tracker = Default::default();
                    secondary = Default::default();
                }
                if at >= next_prune {
                    let _ = policy::prune(&db, p, at);
                    let _ = db.execute_batch("PRAGMA wal_checkpoint(PASSIVE); PRAGMA optimize;");
                    next_prune = at + 3600000;
                }
                if reminders
                    .tick(&db, p, at, active, observe::fullscreen)
                    .is_err()
                {
                    log_failure("reminder");
                }
            }
        }
        // Menu updates may wait for the UI thread. Release SQLite first.
        if status != previous {
            if let Some((on, private)) = status {
                let _ = pause.set_enabled(on && !private);
                let _ = resume.set_enabled(!on && !private);
                let state = if private {
                    "Private"
                } else if on {
                    "Tracking"
                } else {
                    "Paused"
                };
                let _ = tray.set_tooltip(Some(format!("momentum · {state}")));
            }
            previous = status;
        }
        std::thread::park_timeout(Duration::from_millis(delay));
    }
}

#[test]
fn startup_is_quoted_minimized_and_removable_in_an_isolated_key() -> Result<()> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    let root = RegKey::predef(HKEY_CURRENT_USER);
    let name = format!(r"Software\MomentumTest-{}-{}", std::process::id(), now());
    let (key, _) = root.create_subkey(&name)?;
    let path = Path::new(r"Test Folder\Momentum.exe");
    write_startup(&key, path, true)?;
    let command: String = key.get_value("MomentumDesktop")?;
    write_startup(&key, path, false)?;
    write_startup(&key, path, false)?;
    let removed = key.get_value::<String, _>("MomentumDesktop").is_err();
    drop(key);
    root.delete_subkey(&name)?;
    assert_eq!(command, r#""Test Folder\Momentum.exe" --startup"#);
    assert!(removed);
    Ok(())
}
