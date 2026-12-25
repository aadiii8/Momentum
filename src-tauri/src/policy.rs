use crate::{now, uuid, Result};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Rule {
    pub source: String,
    pub name: String,
    pub kind: String,
    pub limit: u32,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Policy {
    pub private: bool,
    pub startup: bool,
    pub tray: bool,
    pub idle: u32,
    pub deep: u32,
    pub gap: u32,
    pub notifications: bool,
    pub daily_limit: u32,
    pub continuous: u32,
    pub retention: u32,
    pub rules: Vec<Rule>,
}
impl Default for Policy {
    fn default() -> Self {
        Self {
            private: false,
            startup: false,
            tray: false,
            idle: 60,
            deep: 25,
            gap: 5,
            notifications: false,
            daily_limit: 60,
            continuous: 0,
            retention: 0,
            rules: vec![],
        }
    }
}

pub fn valid_name(source: &str, name: &str) -> bool {
    if name.is_empty()
        || name.len() > 512
        || name
            .chars()
            .any(|c| c.is_control() || "/\\:?#@".contains(c))
    {
        return false;
    }
    match source {
        "app" => true,
        "site" => {
            name.len() <= 253
                && name.contains('.')
                && name.parse::<std::net::IpAddr>().is_err()
                && name.split('.').all(|s| {
                    !s.is_empty()
                        && s.len() <= 63
                        && s.bytes()
                            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
                })
        }
        _ => false,
    }
}

impl Policy {
    pub fn validate(&self) -> Result<()> {
        if !(15..=3600).contains(&self.idle)
            || !(1..=1440).contains(&self.deep)
            || self.gap > 300
            || self.daily_limit > 1440
            || self.continuous > 1440
            || !matches!(self.retention, 0 | 7 | 30 | 90 | 180 | 365)
            || self.rules.len() > 1000
        {
            return Err("Invalid tracking settings".into());
        }
        let mut keys = std::collections::HashSet::new();
        for r in &self.rules {
            if !valid_name(&r.source, &r.name)
                || r.name != r.name.trim().to_lowercase()
                || r.limit > 1440
                || !matches!(
                    r.kind.as_str(),
                    "productive" | "neutral" | "distracting" | "exclude"
                )
                || !keys.insert((&r.source, &r.name))
            {
                return Err(
                    "Invalid or duplicate rule. Use one exact app or domain per rule.".into(),
                );
            }
        }
        Ok(())
    }
    pub fn rule(&self, source: &str, name: &str) -> Option<&Rule> {
        self.rules
            .iter()
            .find(|r| r.source == source && r.name == name)
    }
    pub fn excluded(&self, source: &str, name: &str) -> bool {
        self.rule(source, name).is_some_and(|r| r.kind == "exclude")
    }
    pub fn cutoff(&self, at: i64) -> i64 {
        if self.retention == 0 {
            0
        } else {
            at - self.retention as i64 * 86_400_000
        }
    }
}

pub fn migrate(db: &Connection) -> Result<()> {
    db.execute_batch("BEGIN IMMEDIATE;
        CREATE TABLE IF NOT EXISTS signals(kind TEXT NOT NULL,name TEXT NOT NULL,start INTEGER NOT NULL,end INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS signal_end ON signals(end,kind,name);
        CREATE TABLE IF NOT EXISTS browser_hints(kind TEXT NOT NULL,name TEXT NOT NULL,seen INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS policy(id INTEGER PRIMARY KEY, data TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS cursors(producer TEXT PRIMARY KEY,through INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS reminders(key TEXT PRIMARY KEY, day TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS current_site(id INTEGER PRIMARY KEY, name TEXT, start INTEGER, end INTEGER, seen INTEGER);
        CREATE TABLE IF NOT EXISTS pause_windows(start INTEGER PRIMARY KEY, end INTEGER);
        CREATE TABLE IF NOT EXISTS privacy_windows(start INTEGER PRIMARY KEY, end INTEGER);
        CREATE INDEX IF NOT EXISTS privacy_end ON privacy_windows(end,start);
        CREATE INDEX IF NOT EXISTS pause_end ON pause_windows(end,start);
        CREATE TABLE IF NOT EXISTS desktop_version(version INTEGER PRIMARY KEY);
        INSERT OR IGNORE INTO cursors SELECT producer,max(end) FROM usage
            WHERE producer IS NOT NULL AND NOT EXISTS(SELECT 1 FROM desktop_version) GROUP BY producer;
        INSERT OR IGNORE INTO desktop_version VALUES(1),(2);
        COMMIT;")?;
    Ok(())
}

pub fn read(db: &Connection) -> Result<Policy> {
    use rusqlite::OptionalExtension;
    let data: Option<String> = db
        .query_row("SELECT data FROM policy WHERE id=1", [], |r| r.get(0))
        .optional()?;
    Ok(match data {
        Some(raw) => serde_json::from_str(&raw)?,
        None => Policy::default(),
    })
}

pub fn prune(db: &Connection, p: &Policy, at: i64) -> Result<()> {
    db.execute("DELETE FROM current_site WHERE seen < ?", [at - 15000])?;
    db.execute("DELETE FROM browser_hints WHERE seen < ?", [at - 12000])?;
    if p.retention > 0 {
        for statement in [
            "DELETE FROM privacy_windows WHERE end<=?",
            "DELETE FROM pause_windows WHERE end<=?",
        ] {
            db.execute(statement, [p.cutoff(at)])?;
        }
        db.execute("DELETE FROM signals WHERE end<=?", [p.cutoff(at)])?;
        db.execute("DELETE FROM usage WHERE end<=?1", [p.cutoff(at)])?;
    }
    Ok(())
}

pub fn store(db: &Connection, p: &Policy) -> Result<()> {
    p.validate()?;
    let before = read(db)?;
    let at = now();
    if p.private != before.private {
        if p.private {
            db.execute(
                "INSERT OR REPLACE INTO privacy_windows(start,end) VALUES(?,NULL)",
                [at],
            )?;
        } else {
            db.execute("UPDATE privacy_windows SET end=? WHERE end IS NULL", [at])?;
        }
    }
    db.execute_batch("DELETE FROM browser_hints; DELETE FROM current_site;")?;
    db.execute(
        "UPDATE preferences SET changed=max(changed+1,?) WHERE id=1",
        [at],
    )?;
    db.execute(
        "INSERT OR REPLACE INTO policy VALUES(1,?)",
        [serde_json::to_string(p)?],
    )?;
    prune(db, p, at)
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Record {
    source: String,
    name: String,
    start: i64,
    end: i64,
    producer: Option<String>,
    visit: Option<String>,
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Archive {
    #[serde(default)]
    planner: Option<serde_json::Value>,
    format: String,
    version: u8,
    created: i64,
    #[serde(default)]
    signals: Vec<crate::signals::Signal>,
    records: Vec<Record>,
    rules: Vec<(String, String, String)>,
    settings: Policy,
    cursors: Vec<(String, i64)>,
}

pub fn backup(db: &mut Connection) -> Result<String> {
    let tx = db.transaction()?;
    let records = tx
        .prepare(
            "SELECT source,name,start,end,producer,visit FROM usage WHERE end>start ORDER BY start",
        )?
        .query_map([], |r| {
            Ok(Record {
                source: r.get(0)?,
                name: r.get(1)?,
                start: r.get(2)?,
                end: r.get(3)?,
                producer: r.get(4)?,
                visit: r.get(5)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let rules = tx
        .prepare("SELECT source,name,project FROM rules")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let cursors = tx
        .prepare("SELECT producer,through FROM cursors")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let data = Archive {
        planner: Some(crate::planner_backup::export(&tx)?),
        format: "momentum-desktop".into(),
        version: 1,
        created: now(),
        signals: crate::signals::read(&tx, 0, i64::MAX)?,
        records,
        rules,
        cursors,
        settings: read(&tx)?,
    };
    tx.commit()?;
    Ok(serde_json::to_string(&data)?)
}

pub fn restore(db: &mut Connection, text: &str, apply: bool) -> Result<usize> {
    let archive: Archive = serde_json::from_str(text)?;
    if archive.format != "momentum-desktop" || archive.version != 1 {
        return Err("Expected Momentum desktop JSON v1".into());
    }
    archive.settings.validate()?;
    let valid_time = |t: i64| t > 0 && t <= now() + 86_400_000;
    for v in &archive.records {
        let ids = match (&v.producer, &v.visit) {
            (Some(p), Some(id)) => v.source == "site" && uuid(p) && uuid(id),
            (None, None) => v.source == "app",
            _ => false,
        };
        if !ids
            || !valid_time(v.start)
            || !valid_time(v.end)
            || v.start >= v.end
            || !valid_name(&v.source, &v.name)
        {
            return Err("Invalid usage record".into());
        }
    }
    for (source, name, project) in &archive.rules {
        if !valid_name(source, name) || project.len() > 128 {
            return Err("Invalid project mapping".into());
        }
    }
    for (id, t) in &archive.cursors {
        if !uuid(id) || !valid_time(*t) {
            return Err("Invalid delivery cursor".into());
        }
    }
    for signal in &archive.signals {
        if !signal.valid()
            || !valid_time(signal.start)
            || !valid_time(signal.end)
            || signal.start >= signal.end
        {
            return Err("Invalid multitasking record".into());
        }
    }
    let count = archive.records.len() + archive.signals.len();
    let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    if let Some(planner)=&archive.planner {
        crate::planner_backup::import(&tx,planner)?;
    }
    if !apply {
        tx.rollback()?;
        return Ok(count);
    }
    let local = read(&tx)?;
    let mut p = archive.settings;
    // Never change device consent or activate OS integrations through a file.
    p.private = local.private;
    p.startup = local.startup;
    p.tray = local.tray;
    p.notifications = local.notifications;
    p.retention = local.retention;
    tx.execute_batch("DELETE FROM usage; DELETE FROM rules; DELETE FROM reminders;")?;
    tx.execute_batch("DELETE FROM signals; DELETE FROM browser_hints; DELETE FROM current_site;")?;
    for s in archive.signals {
        tx.execute(
            "INSERT INTO signals VALUES(?,?,?,?)",
            params![s.kind, s.name, s.start, s.end],
        )?;
    }
    for r in archive.records {
        tx.execute(
            "INSERT INTO usage(source,name,start,end,producer,visit) VALUES(?,?,?,?,?,?)",
            params![r.source, r.name, r.start, r.end, r.producer, r.visit],
        )?;
    }
    for (source, name, project) in archive.rules {
        tx.execute(
            "INSERT INTO rules VALUES(?,?,?)",
            params![source, name, project],
        )?;
    }
    for (id, t) in archive.cursors {
        tx.execute("INSERT INTO cursors VALUES(?,?) ON CONFLICT(producer) DO UPDATE SET through=max(through,excluded.through)",params![id,t])?;
    }
    store(&tx, &p)?;
    tx.commit()?;
    Ok(count)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{enable, receive, rows, setup, Tracker};
    const ID: &str = "ff71e720-03cb-43ed-9b5c-765ba965863c";

    fn fixture() -> Result<Connection> {
        let db = Connection::open_in_memory()?;
        setup(&db)?;
        enable(&db, true)?;
        db.execute(
            "INSERT INTO usage(source,name,start,end) VALUES('app','code',1,2000)",
            [],
        )?;
        db.execute("INSERT INTO rules VALUES('app','code','work')", [])?;
        Ok(db)
    }

    #[test]
    fn archive_round_trip_preserves_device_consent_and_is_atomic() -> Result<()> {
        let mut db = fixture()?;
        let original = backup(&mut db)?;
        enable(&db, false)?;
        db.execute(
            "INSERT INTO usage(source,name,start,end) VALUES('app','brave',2001,3000)",
            [],
        )?;
        assert_eq!(restore(&mut db, &original, false)?, 1);
        assert_eq!(rows(&db, 0, 4000)?.len(), 2);
        let mut bad: serde_json::Value = serde_json::from_str(&original)?;
        bad["rules"] = serde_json::json!([["app", "code", "x"], ["app", "code", "y"]]);
        assert!(restore(&mut db, &bad.to_string(), true).is_err());
        assert_eq!(rows(&db, 0, 4000)?.len(), 2);
        restore(&mut db, &original, true)?;
        let restored = rows(&db, 0, 4000)?;
        assert_eq!(restored.len(), 1);
        assert_eq!(restored[0].project_id.as_deref(), Some("work"));
        assert!(!crate::consent(&db)?.0);
        Ok(())
    }

    fn batch(at: i64) -> crate::Batch {
        serde_json::from_value(serde_json::json!({"producer":ID,"rows":[{
            "version":1,"source":"browser","producerId":ID,"intervalId":ID,"domain":"example.org",
            "startedAt":at,"endedAt":at+1000,"durationMs":1000
        }]}))
        .unwrap()
    }

    #[test]
    fn retention_and_private_periods_never_replay_deleted_or_hidden_visits() -> Result<()> {
        let mut db = fixture()?;
        let p = Policy {
            retention: 7,
            ..Default::default()
        };
        store(&db, &p)?;
        assert_eq!(receive(&mut db, batch(1))?["through"], 1001);
        assert!(rows(&db, 0, 3000)?.is_empty());
        let at = now();
        db.execute(
            "INSERT INTO privacy_windows VALUES(?,?)",
            params![at - 3000, at - 1000],
        )?;
        assert_eq!(receive(&mut db, batch(at - 2500))?["through"], at - 1500);
        assert!(rows(&db, 0, at)?.is_empty());
        setup(&db)?;
        assert_eq!(
            db.query_row("SELECT through FROM cursors WHERE producer=?", [ID], |r| {
                r.get::<_, i64>(0)
            })?,
            at - 1500
        );
        Ok(())
    }

    #[test]
    fn rules_private_and_idle_work_across_samples() -> Result<()> {
        let mut db = fixture()?;
        let mut p = Policy {
            idle: 15,
            private: true,
            ..Default::default()
        };
        store(&db, &p)?;
        let mut t = Tracker::default();
        for i in 1..5 {
            t.sample(&db, i * 1000, Some("game".into()), 0)?;
        }
        assert_eq!(receive(&mut db, batch(now()))?["paused"], true);
        p.private = false;
        p.rules.push(Rule {
            source: "app".into(),
            name: "game".into(),
            kind: "exclude".into(),
            limit: 0,
        });
        p.rules.push(Rule {
            source: "site".into(),
            name: "example.org".into(),
            kind: "exclude".into(),
            limit: 0,
        });
        store(&db, &p)?;
        for i in 6..9 {
            t.sample(&db, i * 1000, Some("game".into()), 0)?;
        }
        receive(&mut db, batch(now() + 2000))?;
        assert_eq!(rows(&db, 0, now() + 4000)?.len(), 1);
        for i in 10..=26 {
            t.sample(&db, i * 1000, Some("code".into()), (i - 10) as u32 * 1000)?;
        }
        assert_eq!(rows(&db, 10000, 30000)?.len(), 0);
        Ok(())
    }
}
