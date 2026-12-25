// Brave passes inherited pipes. No console window or console host is needed.
#![windows_subsystem = "windows"]
use momentum::{open, receive, Result};
use std::io::{Read, Write};

fn main() -> Result<()> {
    // Chromium provides the allowlisted extension origin. No network listener.
    let origin = std::env::args().nth(1).unwrap_or_default();
    let allowed = std::fs::read_to_string(std::env::current_exe()?.with_file_name("brave-id.txt"))?;
    if option_env!("MOMENTUM_BROWSER_ID").is_some_and(|expected| allowed.trim() != expected) {
        return Err("Unexpected extension identity".into());
    }
    if allowed.trim().len() != 32 || !allowed.trim().bytes().all(|c| (b'a'..=b'p').contains(&c)) {
        return Err("Invalid extension identity".into());
    }
    if origin != format!("chrome-extension://{}/", allowed.trim()) {
        return Err("Unexpected origin".into());
    }
    let mut db = open()?;
    let mut input = std::io::stdin().lock();
    let mut output = std::io::stdout().lock();
    let mut header = [0; 4];
    while input.read_exact(&mut header).is_ok() {
        let size = u32::from_le_bytes(header) as usize;
        if size > 100_000 {
            return Err("Oversized request".into());
        }
        let mut bytes = vec![0; size];
        input.read_exact(&mut bytes)?;
        let reply = serde_json::to_vec(&receive(&mut db, serde_json::from_slice(&bytes)?)?)?;
        output.write_all(&(reply.len() as u32).to_le_bytes())?;
        output.write_all(&reply)?;
        output.flush()?;
    }
    Ok(())
}
