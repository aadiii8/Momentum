use crate::{policy::Policy, Result, Row};

use rusqlite::{params, Connection};
use std::collections::{BTreeSet, HashMap};

// Foreground apps and browser visits can cover the same seconds. Use identical
// priority to the UI: non-browser foreground, domain, then browser.
fn spans(data: &[Row]) -> Vec<(usize, i64, i64)> {
    let mut boundaries = Vec::new();
    for (i, r) in data.iter().enumerate() {
        if r.ended_at > r.started_at {
            boundaries.push((r.started_at, true, i));
            boundaries.push((r.ended_at, false, i));
        }
    }
    boundaries.sort_unstable();
    let mut active = BTreeSet::<(u8, i64, &str, usize)>::new();
    let mut last = 0;
    let mut out = vec![];
    for (time, start, i) in boundaries {
        if time > last {
            if let Some(&(_, _, _, id)) = active.first() {
                out.push((id, last, time))
            }
        }
        let r = &data[i];
        let rank = if r.source == "site" {
            1
        } else if matches!(
            r.name.as_str(),
            "brave"
                | "chrome"
                | "msedge"
                | "firefox"
                | "opera"
                | "vivaldi"
                | "chromium"
                | "arc"
                | "opera_gx"
                | "librewolf"
                | "waterfox"
                | "zen"
                | "browser"
        ) {
            2
        } else {
            0
        };
        let key = (rank, r.started_at, r.name.as_str(), i);
        if start {
            active.insert(key);
        } else {
            active.remove(&key);
        }
        last = time;
    }
    out
}

fn limits(data: &[Row], p: &Policy) -> Vec<(String, String)> {
    let mut matched = vec![];
    let mut total = 0;
    let mut times = HashMap::new();
    for (i, a, b) in spans(data) {
        let row = &data[i];
        if let Some(rule) = p
            .rule(&row.source, &row.name)
            .filter(|r| r.kind == "distracting")
        {
            total += b - a;
            let t = times.entry((&row.source, &row.name)).or_insert(0i64);
            *t += b - a;
            if rule.limit > 0 && *t >= i64::from(rule.limit) * 60000 {
                matched.push((
                    format!("{}:{}", row.source, row.name),
                    format!(
                        "A distraction reached its {} minute daily limit.",
                        rule.limit
                    ),
                ));
                *t = i64::MIN;
            }
        }
    }
    if p.daily_limit > 0 && total >= i64::from(p.daily_limit) * 60000 {
        matched.push((
            "daily".into(),
            format!(
                "You reached your {} minute daily distraction limit.",
                p.daily_limit
            ),
        ));
    }
    matched
}

// Ask Windows for the offset at local midnight, which can differ from the
// current offset on a DST transition. Do not cache it across timezone changes.
fn local_day(at: i64) -> Result<(String, i64)> {
    use windows_sys::Win32::{
        Foundation::{FILETIME, SYSTEMTIME},
        System::Time::*,
    };
    const EPOCH: i64 = 11644473600000;
    let ticks = (at + EPOCH) * 10000;
    let mut ft = FILETIME {
        dwLowDateTime: ticks as u32,
        dwHighDateTime: (ticks >> 32) as u32,
    };
    let mut utc = SYSTEMTIME::default();
    let mut local = SYSTEMTIME::default();
    unsafe {
        if FileTimeToSystemTime(&ft, &mut utc) == 0
            || SystemTimeToTzSpecificLocalTime(std::ptr::null(), &utc, &mut local) == 0
        {
            return Err("Local clock unavailable".into());
        }
        local.wHour = 0;
        local.wMinute = 0;
        local.wSecond = 0;
        local.wMilliseconds = 0;
        if TzSpecificLocalTimeToSystemTime(std::ptr::null(), &local, &mut utc) == 0
            || SystemTimeToFileTime(&utc, &mut ft) == 0
        {
            return Err("Local midnight unavailable".into());
        }
    }
    let midnight =
        ((i64::from(ft.dwHighDateTime) << 32) | i64::from(ft.dwLowDateTime)) / 10000 - EPOCH;
    Ok((
        format!("{:04}-{:02}-{:02}", local.wYear, local.wMonth, local.wDay),
        midnight,
    ))
}

#[derive(Default)]
pub struct Monitor {
    last: i64,
    since: i64,
    day: String,
    next: i64,
}

impl Monitor {
    pub fn tick(
        &mut self,
        db: &Connection,
        p: &Policy,
        at: i64,
        active: bool,
        fullscreen: impl Fn() -> bool,
    ) -> Result<()> {
        if !p.notifications || !active || p.private {
            *self = Self::default();
            return Ok(());
        }
        if !(1..=5000).contains(&(at - self.last)) {
            self.since = at;
        }
        self.last = at;
        if p.continuous > 0 && at - self.since >= i64::from(p.continuous) * 60000 {
            self.since = at;
            if fullscreen() {
                return Ok(());
            }
            notify(&format!(
                "You have been active for {} minutes. Consider a break.",
                p.continuous
            ))?;
        }
        if at < self.next && at + 30000 >= self.next {
            return Ok(());
        }
        self.next = at + 15000;
        let (day, midnight) = local_day(at)?;
        self.day = day;
        if !p.rules.iter().any(|r| r.kind == "distracting") {
            return Ok(());
        }
        let data = crate::display_rows(db, midnight, at, at)?;
        for (key, text) in limits(&data, p) {
            let sent: bool = db.query_row(
                "SELECT EXISTS(SELECT 1 FROM reminders WHERE key=? AND day=?)",
                params![key, self.day],
                |r| r.get(0),
            )?;
            if !sent {
                if fullscreen() {
                    return Ok(());
                }
                notify(&text)?;
                db.execute(
                    "INSERT OR REPLACE INTO reminders VALUES(?,?)",
                    params![key, self.day],
                )?;
            }
        }
        Ok(())
    }
}

pub fn notify(message: &str) -> Result<()> {
    use windows::{
        core::HSTRING,
        Data::Xml::Dom::XmlDocument,
        UI::Notifications::{ToastNotification, ToastNotificationManager},
    };
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    let id = "local.momentum.desktop";
    let (key, _) = RegKey::predef(HKEY_CURRENT_USER)
        .create_subkey(format!(r"Software\Classes\AppUserModelId\{id}"))?;
    key.set_value("DisplayName", &"Momentum")?;
    let xml = XmlDocument::new()?;
    xml.LoadXml(&HSTRING::from(format!("<toast><audio silent=\"true\"/><visual><binding template=\"ToastGeneric\"><text>Momentum</text><text>{message}</text></binding></visual></toast>")))?;
    let toast = ToastNotification::CreateToastNotification(&xml)?;
    ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(id))?.Show(&toast)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn local_midnight_is_stable_across_day_boundary() -> Result<()> {
        let (_, midnight) = local_day(crate::now())?;
        assert_eq!(local_day(midnight)?.1, midnight);
        assert_ne!(local_day(midnight - 1)?.0, local_day(midnight)?.0);
        Ok(())
    }

    #[test]
    fn site_overrides_distracting_browser_and_fires_once() {
        let mut p = Policy::default();
        p.daily_limit = 2;
        p.rules.push(crate::policy::Rule {
            source: "app".into(),
            name: "brave".into(),
            kind: "distracting".into(),
            limit: 1,
        });
        let data = vec![
            Row {
                source: "app".into(),
                name: "brave".into(),
                started_at: 0,
                ended_at: 180000,
                project_id: None,
            },
            Row {
                source: "site".into(),
                name: "example.org".into(),
                started_at: 20000,
                ended_at: 120000,
                project_id: None,
            },
        ];
        assert_eq!(limits(&data, &p).len(), 1);
    }
}
