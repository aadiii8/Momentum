pub mod alerts;
pub mod clock;
pub use clock::now;
pub mod policy;
pub mod planner;
mod planner_backup;
pub mod signals;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::{
    path::PathBuf,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

pub fn wall_time() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

pub fn directory() -> PathBuf {
    PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap()).join("Momentum")
}

pub fn open() -> Result<Connection> {
    std::fs::create_dir_all(directory())?;
    let db = Connection::open(directory().join("usage.sqlite"))?;
    setup(&db)?;
    clock::initialize(&db)?;
    Ok(db)
}

pub fn setup(db: &Connection) -> Result<()> {
    db.busy_timeout(Duration::from_secs(4))?;
    db.execute_batch("
        PRAGMA journal_mode=WAL;
        PRAGMA synchronous=NORMAL;
        PRAGMA wal_autocheckpoint=512;
        PRAGMA journal_size_limit=8388608;
        PRAGMA trusted_schema=OFF;
        CREATE TABLE IF NOT EXISTS preferences (
            id INTEGER PRIMARY KEY, enabled INTEGER NOT NULL, changed INTEGER NOT NULL, heartbeat INTEGER NOT NULL
        );
        INSERT OR IGNORE INTO preferences VALUES(1,0,0,0);
        CREATE TABLE IF NOT EXISTS usage (
            id INTEGER PRIMARY KEY, source TEXT NOT NULL, name TEXT NOT NULL,
            start INTEGER NOT NULL, end INTEGER NOT NULL, producer TEXT, visit TEXT,
            UNIQUE(producer,visit)
        );
        CREATE INDEX IF NOT EXISTS usage_end ON usage(end);
        CREATE INDEX IF NOT EXISTS delivery ON usage(producer,end);
        CREATE TABLE IF NOT EXISTS rules (
            source TEXT NOT NULL, name TEXT NOT NULL, project TEXT NOT NULL, PRIMARY KEY(source,name)
        );")?;
    policy::migrate(db)?;
    planner::migrate(db)
}

pub fn consent(db: &Connection) -> rusqlite::Result<(bool, i64)> {
    db.query_row(
        "SELECT enabled, changed FROM preferences WHERE id=1",
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
}

pub fn enable(db: &Connection, enabled: bool) -> rusqlite::Result<()> {
    let tx = db.unchecked_transaction()?;
    let changed = tx.execute(
        "UPDATE preferences SET enabled=?1,changed=max(changed+1,?2) WHERE id=1 AND enabled<>?1",
        params![enabled, now()],
    )?;
    if changed > 0 {
        tx.execute_batch("DELETE FROM browser_hints; DELETE FROM current_site;")?;
        if enabled {
            tx.execute("UPDATE pause_windows SET end=? WHERE end IS NULL", [now()])?;
        } else {
            tx.execute(
                "INSERT OR REPLACE INTO pause_windows VALUES(?,NULL)",
                [now()],
            )?;
        }
    }
    tx.commit()
}

#[derive(Default)]
pub struct Tracker {
    checkpoint: i64,
    last: Option<(String, i64, i64, i64)>, // executable, checkpoint, SQLite row, consent generation
}

impl Tracker {
    pub fn sample(
        &mut self,
        db: &Connection,
        at: i64,
        app: Option<String>,
        idle_ms: u32,
    ) -> Result<()> {
        let (enabled, generation) = consent(db)?;
        let p = policy::read(db)?;
        self.observe(db, at, app, idle_ms, &p, enabled, generation)
    }

    pub fn observe(
        &mut self,
        db: &Connection,
        at: i64,
        app: Option<String>,
        idle_ms: u32,
        p: &policy::Policy,
        enabled: bool,
        generation: i64,
    ) -> Result<()> {
        let timeout = p.idle * 1000;
        let app = app
            .filter(|name| enabled && !p.private && idle_ms < timeout && !p.excluded("app", name));
        let mut id = 0;
        if let Some((previous, last, row, epoch)) = &self.last {
            // A missed heartbeat, clock jump or consent transition ends continuity.
            if enabled && *epoch == generation && (0..=5000).contains(&(at - last)) {
                let end = if idle_ms >= timeout {
                    at - idle_ms as i64
                } else {
                    at
                };
                if *row != 0 {
                    // Checkpoint stable foreground intervals every four seconds.
                    // Always flush on switch or idle, including a same-tick switch.
                    if app.as_ref() != Some(previous)
                        || !(0..4000).contains(&(at - self.checkpoint))
                    {
                        db.prepare_cached("UPDATE usage SET end=max(start,?1) WHERE id=?2 AND source='app' AND name=?3")?
                            .execute(params![end,row,previous])?;
                        self.checkpoint = at;
                    }
                    id = *row;
                } else if end > *last {
                    db.execute(
                        "INSERT INTO usage(source,name,start,end) VALUES('app',?1,?2,?3)",
                        params![previous, last, end],
                    )?;
                    id = db.last_insert_rowid();
                    self.checkpoint = at;
                }
                if app.as_ref() != Some(previous) {
                    id = 0;
                }
            }
        }
        self.last = app.map(|name| (name, at, id, generation));
        Ok(())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Row {
    source: String,
    name: String,
    started_at: i64,
    ended_at: i64,
    project_id: Option<String>,
}

// A current visit is only an overlay. Its final interval replaces it on delivery.
pub fn display_rows(db: &Connection, start: i64, end: i64, at: i64) -> rusqlite::Result<Vec<Row>> {
    use rusqlite::OptionalExtension;
    // Do not count an accepted browser clock skew as time already spent.
    let end = end.min(at);
    if end <= start {
        return Ok(Vec::new());
    }
    let mut data = rows(db, start, end)?;
    if let Some(row)=db.query_row("SELECT c.name,max(c.start,?1),min(c.end,?2),r.project
        FROM current_site c LEFT JOIN rules r ON r.source='site' AND r.name=c.name
        WHERE c.seen>?3 AND c.seen<=?4 AND c.end>?1 AND c.start<?2 AND c.end>c.start AND (SELECT enabled FROM preferences WHERE id=1)=1",
        params![start,end,at-15000,at],|r|Ok(Row{source:"site".into(),name:r.get(0)?,started_at:r.get(1)?,ended_at:r.get(2)?,project_id:r.get(3)?})).optional()?{
        data.push(row);
    }
    Ok(data)
}

pub fn rows(db: &Connection, start: i64, end: i64) -> rusqlite::Result<Vec<Row>> {
    let mut query = db.prepare(
        "SELECT u.source,u.name,max(start,?1),min(end,?2),r.project
        FROM usage u LEFT JOIN rules r USING(source,name)
        WHERE end>?1 AND start<?2 AND end>start ORDER BY start,id",
    )?;
    let results = query.query_map(params![start, end], |r| {
        Ok(Row {
            source: r.get(0)?,
            name: r.get(1)?,
            started_at: r.get(2)?,
            ended_at: r.get(3)?,
            project_id: r.get(4)?,
        })
    })?;
    results.collect()
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Visit {
    source: String,
    version: u8,
    domain: String,
    producer_id: String,
    interval_id: String,
    started_at: i64,
    ended_at: i64,
    duration_ms: i64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Batch {
    producer: String,
    rows: Vec<Visit>,
    #[serde(default)]
    active: Option<Live>,
    #[serde(default)]
    hints: Vec<(String, String)>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Live {
    domain: String,
    started_at: i64,
    verified_at: i64,
}

fn uuid(s: &str) -> bool {
    s.len() == 36
        && s.bytes().enumerate().all(|(i, c)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                c == b'-'
            } else {
                c.is_ascii_hexdigit()
            }
        })
}

fn hidden_interval(db: &Connection, start: i64, end: i64) -> rusqlite::Result<bool> {
    db.query_row("SELECT EXISTS(SELECT 1 FROM (SELECT * FROM privacy_windows UNION ALL SELECT * FROM pause_windows)
        WHERE start < ? AND (end IS NULL OR end > ?))",params![end,start],|r| r.get(0))
}

pub fn receive(db: &mut Connection, batch: Batch) -> Result<serde_json::Value> {
    if batch.hints.len() > 64
        || batch.rows.len() > 100
        || (!batch.producer.is_empty() && !uuid(&batch.producer))
    {
        return Err("invalid batch".into());
    }
    let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let p = policy::read(&tx)?;
    let at = now();
    let paused = !consent(&tx)?.0 || p.private;
    let mut previous = 0;
    let acknowledged: i64 = tx.query_row(
        "SELECT coalesce(max(through),0) FROM cursors WHERE producer=?",
        [&batch.producer],
        |r| r.get(0),
    )?;
    for r in &batch.rows {
        if r.version != 1
            || r.source != "browser"
            || r.producer_id != batch.producer
            || !uuid(&r.producer_id)
            || !uuid(&r.interval_id)
            || r.started_at <= 0
            || r.started_at < previous
            || r.ended_at > at + 60000
            || r.ended_at <= r.started_at
            || r.ended_at - r.started_at != r.duration_ms
            || r.domain.len() > 253
            || !r.domain.contains('.')
            || r.domain.parse::<std::net::IpAddr>().is_ok()
            || !r.domain.split('.').all(|s| {
                !s.is_empty()
                    && s.len() <= 63
                    && s.bytes()
                        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
            })
        {
            return Err("invalid visit".into());
        }
        // A visit may already be in flight when consent changes. Do not
        // save or acknowledge any queued history until tracking resumes.
        if paused {
            continue;
        }
        previous = r.ended_at;
        if previous <= acknowledged {
            continue;
        }
        let hidden = hidden_interval(&tx, r.started_at, r.ended_at)?;
        if hidden || r.ended_at <= p.cutoff(at) || p.excluded("site", &r.domain) {
            continue;
        }
        tx.execute(
            "INSERT OR IGNORE INTO usage(source,name,start,end,producer,visit)
            VALUES('site',?1,?2,?3,?4,?5)",
            params![
                r.domain,
                r.started_at,
                r.ended_at,
                r.producer_id,
                r.interval_id
            ],
        )?;
    }
    if previous > acknowledged {
        tx.execute("INSERT INTO cursors VALUES(?,?) ON CONFLICT(producer) DO UPDATE SET through=max(through,excluded.through)",params![batch.producer,previous])?;
    }
    tx.execute("DELETE FROM browser_hints", [])?;
    if !paused {
        for (kind, domain) in batch.hints.iter().take(64) {
            if matches!(
                kind.as_str(),
                "playing-site" | "background-site" | "window-site"
            ) && policy::valid_name("site", domain)
                && !p.excluded("site", domain)
            {
                tx.execute(
                    "INSERT INTO browser_hints VALUES(?,?,?)",
                    params![kind, domain, at],
                )?;
            }
        }
    }
    tx.execute("DELETE FROM current_site", [])?;
    if let Some(live) = batch.active {
        if !paused
            && policy::valid_name("site", &live.domain)
            && !p.excluded("site", &live.domain)
            && live.started_at > 0
            && live.started_at <= live.verified_at
            && (0..=75000).contains(&(at - live.verified_at))
            && !hidden_interval(&tx, live.started_at, live.verified_at)?
        {
            tx.execute(
                "INSERT INTO current_site VALUES(1,?,?,?,?)",
                params![live.domain, live.started_at, live.verified_at, at],
            )?;
        }
    }
    let through = acknowledged.max(previous);
    let excluded: Vec<_> = p
        .rules
        .iter()
        .filter(|r| r.kind == "exclude" && r.source == "site")
        .map(|r| &r.name)
        .collect();
    tx.execute(
        "UPDATE preferences SET heartbeat=?1 WHERE id=1 AND (heartbeat>?1 OR heartbeat<=?1-4000)",
        [now()],
    )?;
    tx.commit()?;
    Ok(
        serde_json::json!({"trackingTime":now(),"through":through,"paused":paused,"more":!paused && batch.rows.len()==100,"idle":p.idle,"excluded":excluded,"private":p.private,"monitor":p.notifications}),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn memory() -> Connection {
        let db = Connection::open_in_memory().unwrap();
        setup(&db).unwrap();
        db
    }

    #[test]
    fn rapid_switches_flush_even_when_two_samples_share_a_tick() -> Result<()> {
        let db = Connection::open_in_memory()?;
        setup(&db)?;
        enable(&db, true)?;
        let mut tracker = Tracker::default();
        for (at, name) in [
            (1000, "code"),
            (1100, "code"),
            (1300, "code"),
            (1300, "brave"),
            (1600, "game"),
            (1800, "game"),
            (8000, "game"),
            (8100, "game"),
        ] {
            tracker.sample(&db, at, Some(name.into()), 0)?;
        }
        let data = rows(&db, 0, 9000)?;
        assert_eq!(
            data.iter()
                .map(|r| (&*r.name, r.ended_at - r.started_at))
                .collect::<Vec<_>>(),
            [("code", 300), ("brave", 300), ("game", 200), ("game", 100)]
        );
        Ok(())
    }

    #[test]
    fn unchanged_app_checkpoints_are_batched_and_crash_gaps_are_not_filled() -> Result<()> {
        let db = memory();
        enable(&db, true)?;
        let mut tracker = Tracker::default();
        let before = db.total_changes();
        for second in 1..=10 {
            tracker.sample(&db, second * 1000, Some("code".into()), 0)?;
        }
        assert_eq!(db.total_changes() - before, 3);
        drop(tracker);
        let mut recovered = Tracker::default();
        recovered.sample(&db, 60000, Some("code".into()), 0)?;
        recovered.sample(&db, 61000, Some("brave".into()), 0)?;
        let intervals = rows(&db, 0, 70000)?;
        assert_eq!(intervals.len(), 2);
        assert_eq!(
            (intervals[0].ended_at, intervals[1].started_at),
            (10000, 60000)
        );
        Ok(())
    }

    #[test]
    fn repeated_migrations_preserve_rows_and_integrity() -> Result<()> {
        let db = memory();
        db.execute(
            "INSERT INTO usage(source,name,start,end) VALUES('app','code',1000,2000)",
            [],
        )?;
        setup(&db)?;
        setup(&db)?;
        assert_eq!(rows(&db, 0, 3000)?.len(), 1);
        assert_eq!(
            db.query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0))?,
            "ok"
        );
        Ok(())
    }

    #[test]
    fn switches_pauses_and_sleep_do_not_fill_gaps() -> Result<()> {
        let db = memory();
        let mut t = Tracker::default();
        let sample = |t: &mut Tracker, at, name: &str| t.sample(&db, at, Some(name.into()), 0);
        sample(&mut t, 100, "code")?;
        enable(&db, true)?;
        sample(&mut t, 1000, "code")?;
        sample(&mut t, 2000, "brave")?;
        sample(&mut t, 3000, "brave")?;
        sample(&mut t, 400000, "game")?;
        sample(&mut t, 401000, "game")?;
        enable(&db, false)?;
        enable(&db, true)?;
        sample(&mut t, 402000, "code")?;
        sample(&mut t, 403000, "code")?;
        let data = rows(&db, 1500, 402500)?;
        assert_eq!(
            data.iter()
                .map(|r| (&*r.name, r.ended_at - r.started_at))
                .collect::<Vec<_>>(),
            vec![
                ("code", 500),
                ("brave", 1000),
                ("game", 1000),
                ("code", 500)
            ]
        );
        Ok(())
    }

    #[test]
    fn idle_removes_the_threshold_and_rules_apply_on_read() -> Result<()> {
        let db = memory();
        enable(&db, true)?;
        let mut t = Tracker::default();
        for i in 1..=71 {
            t.sample(
                &db,
                i * 1000,
                Some("code".into()),
                i.saturating_sub(11).max(0) as u32 * 1000,
            )?;
        }
        db.execute("INSERT INTO rules VALUES('app','code','work')", [])?;
        let data = rows(&db, 0, 100000)?;
        assert_eq!(data.len(), 1);
        assert_eq!(data[0].ended_at, 11000);
        assert_eq!(data[0].project_id.as_deref(), Some("work"));
        Ok(())
    }

    #[test]
    fn stale_live_site_never_bridges_a_pause_or_private_window() -> Result<()> {
        let mut db = memory();
        enable(&db, true)?;
        let at = now();
        let live = |start| {
            serde_json::from_value::<Batch>(serde_json::json!({
            "producer":"","rows":[],"active":{"domain":"example.org","startedAt":start,"verifiedAt":at}
        })).unwrap()
        };
        for table in ["pause_windows", "privacy_windows"] {
            db.execute(
                &format!("INSERT INTO {table} VALUES(?,?)"),
                params![at - 9000, at - 5000],
            )?;
            receive(&mut db, live(at - 10000))?;
            assert!(display_rows(&db, at - 11000, at, now())?.is_empty());
            receive(&mut db, live(at - 5000))?;
            assert_eq!(display_rows(&db, at - 11000, at, now())?.len(), 1);
            db.execute(&format!("DELETE FROM {table}"), [])?;
        }
        Ok(())
    }

    #[test]
    fn live_report_clips_future_skew_and_rejects_stale_overlays() -> Result<()> {
        let db = memory();
        enable(&db, true)?;
        db.execute(
            "INSERT INTO usage(source,name,start,end) VALUES('site','example.org',100,500)",
            [],
        )?;
        db.execute(
            "INSERT INTO current_site VALUES(1,'stale.org',10,50,50)",
            [],
        )?;
        assert_eq!(
            display_rows(&db, 0, 1000, 350)?
                .iter()
                .find(|row| row.name == "example.org")
                .unwrap()
                .ended_at,
            350
        );
        assert_eq!(display_rows(&db, 0, 1000, 20000)?.len(), 1);
        assert!(display_rows(&db, 400, 1000, 350)?.is_empty());
        db.execute("UPDATE current_site SET seen=100000", [])?;
        assert_eq!(display_rows(&db, 0, 1000, 350)?.len(), 1);
        Ok(())
    }

    #[test]
    fn native_import_is_atomic_idempotent_and_rejects_urls() -> Result<()> {
        let mut db = memory();
        let id = "ff71e720-03cb-43ed-9b5c-765ba965863c";
        let row = serde_json::json!({"version":1,"source":"browser","producerId":id,"intervalId":id,
            "startedAt":10,"endedAt":30,"durationMs":20,"domain":"example.org"});
        let parse = |rows| {
            serde_json::from_value::<Batch>(serde_json::json!({"producer":id,"rows":rows})).unwrap()
        };
        let deferred = receive(&mut db, parse(vec![row.clone()]))?;
        assert_eq!(deferred["through"], 0);
        assert_eq!(deferred["paused"], true);
        assert!(rows(&db, 0, 100)?.is_empty());
        enable(&db, true)?;
        let mut bad = row.clone();
        bad["domain"] = "example.org/private".into();
        assert!(receive(&mut db, parse(vec![row.clone(), bad])).is_err());
        assert_eq!(rows(&db, 0, 100)?.len(), 0);
        for _ in 0..2 {
            assert_eq!(receive(&mut db, parse(vec![row.clone()]))?["through"], 30);
        }
        assert_eq!(rows(&db, 0, 100)?.len(), 1);
        Ok(())
    }
}
