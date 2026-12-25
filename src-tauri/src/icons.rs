use base64::{engine::general_purpose::STANDARD, Engine};
use image::{codecs::png::PngEncoder, ExtendedColorType, ImageEncoder};
use std::{
    collections::HashMap,
    os::windows::ffi::OsStrExt,
    path::Path,
    ptr::null_mut,
    sync::{Mutex, OnceLock},
};
use windows_sys::Win32::{
    Graphics::Gdi::*,
    UI::{
        Shell::ExtractIconExW,
        WindowsAndMessaging::{DestroyIcon, DrawIconEx, DI_NORMAL},
    },
};

fn cache() -> &'static Mutex<HashMap<String, String>> {
    static CACHE: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
    CACHE.get_or_init(Default::default)
}

// Extract only the executable's small image. Never cache executable paths.
fn png(path: &Path) -> Option<String> {
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain([0]).collect();
    let mut icon = null_mut();
    let mut rgba = vec![0u8; 32 * 32 * 4];
    unsafe {
        if ExtractIconExW(wide.as_ptr(), 0, &mut icon, null_mut(), 1) != 1 || icon.is_null() {
            return None;
        }
        let dc = CreateCompatibleDC(null_mut());
        if dc.is_null() {
            DestroyIcon(icon);
            return None;
        }
        let mut info = BITMAPINFO::default();
        info.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
        info.bmiHeader.biWidth = 32;
        info.bmiHeader.biHeight = -32;
        info.bmiHeader.biPlanes = 1;
        info.bmiHeader.biBitCount = 32;
        let mut bits = null_mut();
        let bmp = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
        if !bmp.is_null() {
            let old = SelectObject(dc, bmp);
            if DrawIconEx(dc, 0, 0, icon, 32, 32, 0, null_mut(), DI_NORMAL) != 0 && !bits.is_null()
            {
                GdiFlush();
                std::ptr::copy_nonoverlapping(bits as *const u8, rgba.as_mut_ptr(), rgba.len());
            }
            SelectObject(dc, old);
            DeleteObject(bmp);
        }
        DeleteDC(dc);
        DestroyIcon(icon);
    }
    if rgba.chunks_exact(4).all(|p| p[3] == 0) {
        return None;
    }
    for pixel in rgba.chunks_exact_mut(4) {
        pixel.swap(0, 2)
    }
    let mut data = Vec::new();
    PngEncoder::new(&mut data)
        .write_image(&rgba, 32, 32, ExtendedColorType::Rgba8)
        .ok()?;
    Some(format!("data:image/png;base64,{}", STANDARD.encode(data)))
}

pub fn remember(name: &str, path: &Path) {
    if !path.is_absolute() || path.to_string_lossy().starts_with(r"\\") {
        return;
    }
    if let Ok(mut icons) = cache().lock() {
        if icons.len() >= 256 || icons.contains_key(name) {
            return;
        }
        icons.insert(name.to_owned(), png(path).unwrap_or_default());
    }
}

#[tauri::command]
pub async fn app_icons(names: Vec<String>) -> HashMap<String, String> {
    use winreg::{
        enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE},
        RegKey,
    };
    for name in names.iter().take(128) {
        if !crate::policy::valid_name("app", name)
            || cache().lock().is_ok_and(|c| c.contains_key(name))
        {
            continue;
        }
        for root in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
            let key = format!(r"Software\Microsoft\Windows\CurrentVersion\App Paths\{name}.exe");
            if let Ok(value) = RegKey::predef(root)
                .open_subkey(key)
                .and_then(|k| k.get_value::<String, _>(""))
            {
                let path = Path::new(value.trim_matches('"'));
                if path
                    .file_stem()
                    .is_some_and(|s| s.eq_ignore_ascii_case(name.as_str()))
                {
                    remember(name, path)
                }
            }
        }
    }
    let Ok(map) = cache().lock() else {
        return Default::default();
    };
    names
        .into_iter()
        .filter_map(|n| {
            map.get(&n)
                .filter(|url| !url.is_empty())
                .map(|v| (n, v.clone()))
        })
        .collect()
}
