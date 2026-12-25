//! Windows uptime advances during sleep and is independent of manual clock edits.
//! One epoch per boot keeps the native host and desktop on the same timeline.
use rusqlite::{params, Connection};
use std::sync::OnceLock;
use windows_sys::Win32::System::SystemInformation::GetTickCount64;
use winreg::{enums::HKEY_LOCAL_MACHINE, RegKey};

static EPOCH: OnceLock<i64> = OnceLock::new();

fn uptime() -> i64 {
    unsafe { GetTickCount64() as i64 }
}

pub fn now() -> i64 {
    EPOCH
        .get()
        .map_or_else(crate::wall_time, |epoch| epoch + uptime())
}

fn anchor(db: &Connection, boot: u32, ticks: i64, wall: i64) -> rusqlite::Result<i64> {
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS clock_anchor(
        id INTEGER PRIMARY KEY CHECK(id=1), boot INTEGER NOT NULL,
        ticks INTEGER NOT NULL, epoch INTEGER NOT NULL)",
    )?;
    // The conditional upsert also handles concurrent desktop and bridge launches.
    db.execute(
        "INSERT INTO clock_anchor VALUES(1,?1,?2,?3)
        ON CONFLICT(id) DO UPDATE SET boot=?1,ticks=?2,epoch=?3
        WHERE boot<>?1 OR ticks>?2+1000",
        params![boot, ticks, wall - ticks],
    )?;
    db.query_row("SELECT epoch FROM clock_anchor WHERE id=1", [], |r| {
        r.get(0)
    })
}

pub fn initialize(db: &Connection) -> rusqlite::Result<()> {
    let boot = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(r"SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management\PrefetchParameters")
        .and_then(|key| key.get_value::<u32,_>("BootId"));
    let ticks = uptime();
    let wall = crate::wall_time();
    let epoch = match boot {
        Ok(id) => anchor(db, id, ticks, wall)?,
        Err(_) => wall - ticks,
    };
    let _ = EPOCH.set(epoch);
    Ok(())
}

#[derive(Default)]
pub struct Changes(Option<i64>);

impl Changes {
    pub fn observe(
        &mut self,
        db: &Connection,
        at: i64,
        wall: i64,
        enabled: bool,
    ) -> rusqlite::Result<()> {
        let offset = wall - at;
        let Some(last) = self.0.filter(|_| enabled) else {
            self.0 = enabled.then_some(offset);
            return Ok(());
        };
        let delta = offset - last;
        if delta.abs() >= 2000 {
            // A one-millisecond annotation is never included in usage or idle totals.
            db.execute(
                "INSERT INTO signals(kind,name,start,end) VALUES('clock',?1,?2,?3)",
                params![
                    ((delta as f64 / 1000.).round() as i64).to_string(),
                    at,
                    at + 1
                ],
            )?;
        }
        self.0 = Some(offset);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn game_switches_follow_elapsed_time_across_both_clock_edits() -> crate::Result<()> {
        let db = Connection::open_in_memory()?;
        crate::setup(&db)?;
        crate::enable(&db, true)?;
        let base = 1_800_000_000_000;
        let mut tracker = crate::Tracker::default();
        let mut changes = Changes::default();
        for (i, (app, shift)) in [
            ("code", 0),
            ("game", -86400000),
            ("game", -86400000),
            ("code", 0),
            ("code", 0),
        ]
        .into_iter()
        .enumerate()
        {
            let ticks = 10000 + i as i64 * 1000;
            let wall = base + ticks + shift;
            let at = anchor(&db, 12, ticks, wall)? + ticks;
            assert_eq!(at, base + ticks);
            changes.observe(&db, at, wall, true)?;
            tracker.sample(&db, at, Some(app.into()), 0)?;
        }
        let rows = crate::rows(&db, base, base + 20000)?;
        assert_eq!(
            rows.iter().map(|r| r.ended_at - r.started_at).sum::<i64>(),
            4000
        );
        let game = rows.iter().find(|r| r.name == "game").unwrap();
        assert_eq!(
            (game.started_at, game.ended_at),
            (base + 11000, base + 13000)
        );
        let markers = crate::signals::read(&db, base, base + 20000)?;
        assert_eq!(
            markers.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(),
            ["-86400", "86400"]
        );
        assert!(markers.iter().all(|s| s.valid()));
        assert_eq!(anchor(&db, 13, 1000, base + 50000)?, base + 49000);
        Ok(())
    }

    #[test]
    fn wake_after_a_clock_change_never_charges_sleep_to_the_game() -> crate::Result<()> {
        let db = Connection::open_in_memory()?;
        crate::setup(&db)?;
        crate::enable(&db, true)?;
        let mut tracker = crate::Tracker::default();
        let wall = 1_800_000_000_000;
        for ticks in [10000, 11000, 3611000, 3612000] {
            let offset = if ticks > 11000 { 86400000 } else { 0 };
            let at = anchor(&db, 9, ticks, wall + ticks + offset)? + ticks;
            tracker.sample(&db, at, Some("game".into()), 0)?;
        }
        let data = crate::rows(&db, wall, wall + 4000000)?;
        assert_eq!(data.len(), 2);
        assert_eq!(data[1].started_at - data[0].ended_at, 3600000);
        assert_eq!(
            data.iter().map(|r| r.ended_at - r.started_at).sum::<i64>(),
            2000
        );
        Ok(())
    }

    #[test]
    fn privacy_and_small_corrections_do_not_leave_markers() -> crate::Result<()> {
        let db = Connection::open_in_memory()?;
        crate::setup(&db)?;
        let mut changes = Changes::default();
        for (at, wall, enabled) in [
            (1000, 1000, true),
            (2000, 2200, true),
            (3000, 60000, false),
            (4000, 61000, true),
        ] {
            changes.observe(&db, at, wall, enabled)?;
        }
        assert!(crate::signals::read(&db, 0, 10000)?.is_empty());
        Ok(())
    }
}
