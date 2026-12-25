use super::{policy::Policy, process_name};
use momentum::signals::Sample;
use windows::Media::{
    Control::{
        GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    },
    MediaPlaybackType,
};
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, RECT},
    Graphics::{
        Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS},
        Gdi::{
            GetMonitorInfoW, MonitorFromPoint, MonitorFromWindow, MONITORINFO,
            MONITOR_DEFAULTTONULL,
        },
    },
    System::StationsAndDesktops::{
        CloseDesktop, GetUserObjectInformationW, OpenInputDesktop, DESKTOP_READOBJECTS, UOI_NAME,
    },
    UI::WindowsAndMessaging::*,
};

fn covers_monitor(rect: RECT, monitor: RECT) -> bool {
    rect.left <= monitor.left
        && rect.top <= monitor.top
        && rect.right >= monitor.right
        && rect.bottom >= monitor.bottom
}

// Only evaluated immediately before sending an opt-in reminder. A movie can
// cover the secondary monitor even when another application has focus.
pub fn fullscreen() -> bool {
    let mut windows: Vec<Window> = Vec::new();
    unsafe {
        if EnumWindows(Some(collect), (&mut windows as *mut Vec<Window>) as isize) == 0 {
            return true;
        }
        windows.iter().any(|w| {
            let monitor = MonitorFromWindow(w.hwnd, MONITOR_DEFAULTTONULL);
            if monitor.is_null() {
                return false;
            }
            let mut info = MONITORINFO::default();
            info.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
            GetMonitorInfoW(monitor, &mut info) == 0 || covers_monitor(w.rect, info.rcMonitor)
        })
    }
}

pub fn unlocked() -> bool {
    unsafe {
        let desk = OpenInputDesktop(0, 0, DESKTOP_READOBJECTS);
        if desk.is_null() {
            return false;
        }
        // Reject secure desktops (lock, sign-in, UAC) even when the handle is readable.
        let mut name = [0u16; 64];
        let ok = GetUserObjectInformationW(
            desk,
            UOI_NAME,
            name.as_mut_ptr().cast(),
            std::mem::size_of_val(&name) as u32,
            std::ptr::null_mut(),
        );
        CloseDesktop(desk);
        let len = name.iter().position(|v| *v == 0).unwrap_or(name.len());
        ok != 0 && String::from_utf16_lossy(&name[..len]).eq_ignore_ascii_case("default")
    }
}

struct Window {
    hwnd: HWND,
    rect: RECT,
    top: bool,
}
unsafe extern "system" fn collect(hwnd: HWND, data: LPARAM) -> i32 {
    let windows = &mut *(data as *mut Vec<Window>);
    if IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 || hwnd == GetShellWindow() {
        return 1;
    }
    let style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
    if style & WS_EX_TRANSPARENT != 0 {
        return 1;
    }
    let mut hidden = 0u32;
    DwmGetWindowAttribute(
        hwnd,
        DWMWA_CLOAKED as u32,
        (&mut hidden as *mut u32).cast(),
        4,
    );
    if hidden != 0 {
        return 1;
    }
    let mut rect = RECT::default();
    if DwmGetWindowAttribute(
        hwnd,
        DWMWA_EXTENDED_FRAME_BOUNDS as u32,
        (&mut rect as *mut RECT).cast(),
        16,
    ) < 0
        && GetWindowRect(hwnd, &mut rect) == 0
    {
        return 1;
    }
    if rect.right - rect.left >= 100 && rect.bottom - rect.top >= 72 {
        windows.push(Window {
            hwnd,
            rect,
            top: style & WS_EX_TOPMOST != 0,
        });
    }
    1
}

fn separated(r: RECT, front: RECT) -> bool {
    let overlap = (r.right.min(front.right) - r.left.max(front.left)).max(0) as i64
        * (r.bottom.min(front.bottom) - r.top.max(front.top)).max(0) as i64;
    overlap * 10 < (r.right - r.left) as i64 * (r.bottom - r.top) as i64
}

fn contains(r: &RECT, x: i32, y: i32) -> bool {
    x >= r.left && x < r.right && y >= r.top && y < r.bottom
}

// EnumWindows yields Z order. Sample a fixed lattice instead of inspecting pixels.
pub fn visible(policy: &Policy) -> Sample {
    let mut windows: Vec<Window> = Vec::new();
    let mut result = Sample::new();
    unsafe {
        EnumWindows(Some(collect), (&mut windows as *mut Vec<Window>) as isize);
    }
    let front = unsafe { GetForegroundWindow() };
    let active = windows.iter().find(|w| w.hwnd == front);
    for (i, w) in windows.iter().enumerate() {
        if w.hwnd == front {
            continue;
        }
        let r = w.rect;
        let width = r.right - r.left;
        let height = r.bottom - r.top;
        let mut count = 0;
        for col in 0..10 {
            for row in 0..8 {
                let x = r.left + width * (2 * col + 1) / 20;
                let y = r.top + height * (2 * row + 1) / 16;
                if windows[..i].iter().any(|prior| contains(&prior.rect, x, y)) {
                    continue;
                }
                let point = windows_sys::Win32::Foundation::POINT { x, y };
                if !unsafe { MonitorFromPoint(point, MONITOR_DEFAULTTONULL) }.is_null() {
                    count += 1
                }
            }
        }
        if count < 12 || width * height < 40000 {
            continue;
        }
        let Some(name) = process_name(w.hwnd, policy) else {
            continue;
        };
        if policy.excluded("app", &name)
            || matches!(
                name.as_str(),
                "shellexperiencehost" | "searchhost" | "startmenuexperiencehost" | "textinputhost"
            )
        {
            continue;
        }
        let split = active.is_some_and(|a| separated(r, a.rect));
        let pip = w.top
            && width <= 1100
            && height <= 720
            && width > height
            && matches!(name.as_str(), "brave" | "chrome" | "msedge" | "firefox");
        let kind = if pip {
            "pip"
        } else if split {
            "split"
        } else {
            "visible"
        };
        result.insert((kind.into(), name));
    }
    result
}

#[derive(Default)]
pub struct Media {
    manager: Option<Manager>,
}
impl Media {
    pub fn playing(&mut self, policy: &Policy) -> Sample {
        let mut result = Sample::new();
        if self.manager.is_none() {
            self.manager = Manager::RequestAsync().and_then(|op| op.join()).ok();
        }
        let Some(manager) = &self.manager else {
            return result;
        };
        let Ok(sessions) = manager.GetSessions() else {
            self.manager = None;
            return result;
        };
        for session in sessions {
            let Ok(info) = session.GetPlaybackInfo() else {
                continue;
            };
            if info.PlaybackStatus().ok() != Some(Status::Playing) {
                continue;
            }
            let Ok(id) = session.SourceAppUserModelId() else {
                continue;
            };
            let raw = id.to_string_lossy().to_lowercase();
            let name = if raw.contains("brave") {
                "brave"
            } else if raw.contains("spotify") {
                "spotify"
            } else if raw.contains("chrome") {
                "chrome"
            } else if raw.contains("msedge") {
                "msedge"
            } else if raw.contains("firefox") {
                "firefox"
            } else {
                raw.split('!').next().unwrap_or("").trim_end_matches(".exe")
            };
            if !momentum::policy::valid_name("app", name) || policy.excluded("app", name) {
                continue;
            }
            let kind = match info.PlaybackType().and_then(|v| v.Value()).ok() {
                Some(MediaPlaybackType::Video) => "video",
                Some(MediaPlaybackType::Music) => "audio",
                _ => "media",
            };
            result.insert((kind.into(), name.into()));
        }
        result
    }
}

// The Tauri event loop owns this out-of-context notification. No callback
// inspects a window or stores an identifier. The tracker rechecks consent,
// lock and idle state on wake. Its normal timeout also covers missed events.
pub fn wake_on_switch(worker: std::thread::Thread) {
    use windows_sys::Win32::UI::Accessibility::{SetWinEventHook, HWINEVENTHOOK};
    static WORKER: std::sync::OnceLock<std::thread::Thread> = std::sync::OnceLock::new();
    unsafe extern "system" fn switched(
        _: HWINEVENTHOOK,
        _: u32,
        _: HWND,
        _: i32,
        _: i32,
        _: u32,
        _: u32,
    ) {
        if let Some(worker) = WORKER.get() {
            worker.unpark();
        }
    }
    if WORKER.set(worker).is_ok() {
        // Windows releases the hook when this message-loop thread exits.
        unsafe {
            SetWinEventHook(
                EVENT_SYSTEM_FOREGROUND,
                EVENT_SYSTEM_FOREGROUND,
                std::ptr::null_mut(),
                Some(switched),
                0,
                0,
                WINEVENT_OUTOFCONTEXT,
            );
        }
    }
}

#[test]
fn fullscreen_and_split_use_each_monitors_actual_origin() {
    let primary = RECT {
        left: 0,
        top: 0,
        right: 1920,
        bottom: 1080,
    };
    let left = RECT {
        left: -2560,
        top: -200,
        right: 0,
        bottom: 1240,
    };
    let game = RECT {
        left: -2562,
        top: -202,
        right: 2,
        bottom: 1242,
    };
    assert!(covers_monitor(game, left));
    assert!(covers_monitor(primary, primary));
    assert!(!covers_monitor(game, primary));
    assert!(!covers_monitor(
        RECT {
            bottom: 1040,
            ..primary
        },
        primary
    ));
    assert!(separated(game, primary));
    assert!(!separated(left, game));
    assert!(!contains(&left, 0, 0));
    assert!(contains(&left, -1, 0));
}
