//! Optional desktop OAuth. Only the verified account label crosses back into the WebView.
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    ffi::c_void,
    io::{BufRead, BufReader, Read, Write},
    net::TcpListener,
    ptr::{null, null_mut},
    time::{Duration, Instant},
};
use tauri::Url;
use windows_sys::{
    core::w,
    Win32::{Networking::WinHttp::*, UI::Shell::ShellExecuteW},
};

type Result<T> = std::result::Result<T, &'static str>;
const FAILED: &str =
    "Google sign-in failed. Check your connection and desktop client configuration.";
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}
struct Handle(*mut c_void);
impl Handle {
    fn check(h: *mut c_void) -> Result<Self> {
        if h.is_null() {
            Err(FAILED)
        } else {
            Ok(Self(h))
        }
    }
}
impl Drop for Handle {
    fn drop(&mut self) {
        unsafe {
            WinHttpCloseHandle(self.0);
        }
    }
}

// Windows handles TLS and certificate verification. Do not follow redirects with credentials.
fn request(host: &str, path: &str, header: &str, body: &str) -> Result<Value> {
    unsafe {
        let session = Handle::check(WinHttpOpen(
            w!("momentum"),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            null(),
            null(),
            0,
        ))?;
        WinHttpSetTimeouts(session.0, 10000, 10000, 10000, 15000);
        let connection = Handle::check(WinHttpConnect(session.0, wide(host).as_ptr(), 443, 0))?;
        let req = Handle::check(WinHttpOpenRequest(
            connection.0,
            if body.is_empty() {
                w!("GET")
            } else {
                w!("POST")
            },
            wide(path).as_ptr(),
            null(),
            null(),
            null(),
            WINHTTP_FLAG_SECURE,
        ))?;
        let flags = WINHTTP_DISABLE_REDIRECTS | WINHTTP_DISABLE_COOKIES;
        let len = body.len() as u32;
        if WinHttpSetOption(
            req.0,
            WINHTTP_OPTION_DISABLE_FEATURE,
            (&flags as *const u32).cast(),
            4,
        ) == 0
            || WinHttpSendRequest(
                req.0,
                wide(header).as_ptr(),
                u32::MAX,
                if len == 0 {
                    null()
                } else {
                    body.as_ptr().cast()
                },
                len,
                len,
                0,
            ) == 0
            || WinHttpReceiveResponse(req.0, null_mut()) == 0
        {
            return Err(FAILED);
        }
        let mut bytes = Vec::new();
        loop {
            let mut buf = [0u8; 4096];
            let mut n = 0;
            if WinHttpReadData(req.0, buf.as_mut_ptr().cast(), 4096, &mut n) == 0
                || bytes.len() > 65536
            {
                return Err(FAILED);
            }
            if n == 0 {
                break;
            }
            bytes.extend_from_slice(&buf[..n as usize]);
        }
        serde_json::from_slice(&bytes).map_err(|_| FAILED)
    }
}
fn nonce() -> Result<String> {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).map_err(|_| FAILED)?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}
fn callback(line: &str, state: &str) -> Option<Result<String>> {
    let target = line.strip_prefix("GET /?")?.split_whitespace().next()?;
    let url = Url::parse(&format!("http://127.0.0.1/?{target}")).ok()?;
    let mut pairs = url.query_pairs();
    if pairs.clone().find(|(k, _)| k == "state")?.1 != state {
        return None;
    }
    Some(
        pairs
            .find(|(k, _)| k == "code")
            .map(|(_, v)| v.into_owned())
            .ok_or("Google sign-in cancelled."),
    )
}
fn authorize(client: &str, secret: &str) -> Result<Value> {
    if !client.ends_with(".apps.googleusercontent.com")
        || client.len() > 256
        || secret.is_empty()
        || secret.len() > 256
    {
        return Err("Choose the Google Desktop app client JSON.");
    }
    let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|_| FAILED)?;
    listener.set_nonblocking(true).map_err(|_| FAILED)?;
    let redirect = format!("http://{}/", listener.local_addr().map_err(|_| FAILED)?);
    let state = nonce()?;
    let verifier = nonce()?;
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let mut url = Url::parse("https://accounts.google.com/o/oauth2/v2/auth").unwrap();
    url.query_pairs_mut().extend_pairs([
        ("client_id", client),
        ("redirect_uri", &redirect),
        ("state", &state),
        ("response_type", "code"),
        ("scope", "openid email profile"),
        ("prompt", "select_account"),
        ("code_challenge_method", "S256"),
        ("code_challenge", &challenge),
    ]);
    if unsafe {
        ShellExecuteW(
            null_mut(),
            w!("open"),
            wide(url.as_str()).as_ptr(),
            null(),
            null(),
            1,
        )
    } as isize
        <= 32
    {
        return Err("Could not open the default browser.");
    }
    let start = Instant::now();
    let code = loop {
        if start.elapsed() > Duration::from_secs(120) {
            return Err("Google sign-in timed out.");
        }
        match listener.accept() {
            Ok((mut stream, _)) => {
                stream
                    .set_read_timeout(Some(Duration::from_secs(2)))
                    .map_err(|_| FAILED)?;
                let mut line = String::new();
                if BufReader::new((&stream).take(8192))
                    .read_line(&mut line)
                    .is_err()
                {
                    continue;
                }
                if let Some(result) = callback(&line, &state) {
                    let _=stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nCache-Control: no-store\r\nConnection: close\r\n\r\nReturn to momentum. You can close this tab.");
                    break result?;
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(150))
            }
            _ => return Err(FAILED),
        }
    };
    drop(listener);
    let mut form = Url::parse("https://oauth2.googleapis.com/token").unwrap();
    form.query_pairs_mut().extend_pairs([
        ("code", code.as_str()),
        ("client_id", client),
        ("client_secret", secret),
        ("redirect_uri", &redirect),
        ("grant_type", "authorization_code"),
        ("code_verifier", &verifier),
    ]);
    let response = request(
        "oauth2.googleapis.com",
        "/token",
        "Content-Type: application/x-www-form-urlencoded\r\n",
        form.query().unwrap(),
    )?;
    let token = response["access_token"].as_str().ok_or(FAILED)?;
    let profile = request(
        "openidconnect.googleapis.com",
        "/v1/userinfo",
        &format!("Authorization: Bearer {token}\r\n"),
        "",
    )?;
    if profile["email_verified"] != true {
        return Err("Google could not verify this email.");
    }
    let email = profile["email"].as_str().ok_or(FAILED)?;
    Ok(json!({"email":email,"name":profile["name"].as_str().unwrap_or(email)}))
}

#[tauri::command]
pub fn google_configured() -> bool {
    option_env!("MOMENTUM_GOOGLE_ID").is_some() && option_env!("MOMENTUM_GOOGLE_SECRET").is_some()
}

#[tauri::command]
pub async fn google_login(config: Option<Value>) -> std::result::Result<Value, String> {
    static BUSY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    use std::sync::atomic::Ordering;
    if BUSY.swap(true, Ordering::AcqRel) {
        return Err("A sign-in is already open.".into());
    }
    let result = tauri::async_runtime::spawn_blocking(move || {
        let data = config.unwrap_or_default();
        let installed = &data["installed"];
        authorize(
            option_env!("MOMENTUM_GOOGLE_ID")
                .or(installed["client_id"].as_str())
                .unwrap_or(""),
            option_env!("MOMENTUM_GOOGLE_SECRET")
                .or(installed["client_secret"].as_str())
                .unwrap_or(""),
        )
    })
    .await;
    BUSY.store(false, Ordering::Release);
    result.map_err(|_| FAILED)?.map_err(String::from)
}

#[test]
fn only_accept_current_login() {
    assert!(callback("GET /?code=bad&state=other HTTP/1.1", "expected").is_none());
    assert!(callback("GET /?code=bad HTTP/1.1", "expected").is_none());
    assert_eq!(
        callback("GET /?state=expected&code=a%2Bb HTTP/1.1", "expected"),
        Some(Ok("a+b".into()))
    );
    assert!(
        callback("GET /?state=expected&error=denied HTTP/1.1", "expected")
            .unwrap()
            .is_err()
    );
}
