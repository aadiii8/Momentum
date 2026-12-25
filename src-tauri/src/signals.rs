use crate::{policy, Result};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

#[derive(Serialize, Deserialize, Debug)]
#[serde(deny_unknown_fields)]
pub struct Signal {
    pub kind: String,
    pub name: String,
    pub start: i64,
    pub end: i64,
}
impl Signal {
    pub fn valid(&self) -> bool {
        match self.kind.as_str() {
            "visible" | "split" | "pip" | "media" | "video" | "audio" => {
                policy::valid_name("app", &self.name)
            }
            "background-site" | "playing-site" | "window-site" => {
                policy::valid_name("site", &self.name)
            }
            "clock" => {
                self.name.parse::<i64>().is_ok_and(|v| v.unsigned_abs() <= 8_640_000_000_000)
                    && self.start.checked_add(1) == Some(self.end)
            }
            "idle" => self.name.is_empty(),
            _ => false,
        }
    }
}

pub fn read(db: &Connection, start: i64, end: i64) -> rusqlite::Result<Vec<Signal>> {
    let mut stmt=db.prepare("SELECT kind,name,max(start,?1),min(end,?2) FROM signals WHERE end>?1 AND start<?2 ORDER BY start")?;
    let rows = stmt.query_map(params![start, end], |r| {
        Ok(Signal {
            kind: r.get(0)?,
            name: r.get(1)?,
            start: r.get(2)?,
            end: r.get(3)?,
        })
    })?;
    rows.collect()
}

pub type Sample = BTreeSet<(String, String)>;

#[derive(Default)]
pub struct Monitor {
    previous: Sample,
    last: i64,
    generation: i64,
}
impl Monitor {
    pub fn sample(&mut self, db: &Connection, at: i64, epoch: i64, current: Sample) -> Result<()> {
        // Only connect adjacent, corroborated observations. Never span sleep, restart or privacy changes.
        if self.generation == epoch && (1..=5000).contains(&(at - self.last)) {
            for (kind, name) in current.intersection(&self.previous) {
                if db.execute(
                    "UPDATE signals SET end=? WHERE kind=? AND name=? AND end=?",
                    params![at, kind, name, self.last],
                )? == 0
                {
                    db.execute(
                        "INSERT INTO signals(kind,name,start,end) VALUES(?,?,?,?)",
                        params![kind, name, self.last, at],
                    )?;
                }
            }
        }
        self.previous = current;
        self.last = at;
        self.generation = epoch;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn signals_require_continuity_and_survive_backup() -> Result<()> {
        let mut db = Connection::open_in_memory()?;
        crate::setup(&db)?;
        let mut m = Monitor::default();
        let sample = || Sample::from([("visible".to_string(), "code".to_string())]);
        for (at, epoch) in [
            (1000, 1),
            (2000, 1),
            (3000, 1),
            (10000, 1),
            (11000, 2),
            (12000, 2),
        ] {
            m.sample(&db, at, epoch, sample())?;
        }
        let archive = policy::backup(&mut db)?;
        policy::restore(&mut db, &archive, true)?;
        let rows = read(&db, 1500, 12000)?;
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].end - rows[0].start, 1500);
        assert_eq!(rows[1].start, 11000);
        Ok(())
    }
}
