use crate::Result;
use rusqlite::{params, Connection, Params};
use serde_json::{json, Value};

pub fn migrate(db: &Connection) -> Result<()> {
    db.execute_batch(
        "
 CREATE TABLE IF NOT EXISTS labels(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE COLLATE NOCASE NOT NULL);
 CREATE TABLE IF NOT EXISTS project_info(project TEXT PRIMARY KEY,label INTEGER,notes TEXT,start TEXT,target TEXT);
 CREATE TABLE IF NOT EXISTS series(id INTEGER PRIMARY KEY AUTOINCREMENT,next TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,notes TEXT,period TEXT NOT NULL,day TEXT NOT NULL,due TEXT,project TEXT,label INTEGER,goal INTEGER,series INTEGER,prior INTEGER UNIQUE,position INTEGER, UNIQUE(series,day));
 CREATE INDEX IF NOT EXISTS agenda ON tasks(period,day,position);
 CREATE INDEX IF NOT EXISTS history ON tasks(day);
 CREATE INDEX IF NOT EXISTS by_project ON tasks(project,day);
 CREATE INDEX IF NOT EXISTS by_label ON tasks(label,day);
 CREATE TABLE IF NOT EXISTS completions(task INTEGER PRIMARY KEY,stamp INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS task_sessions(session TEXT PRIMARY KEY,task INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS by_task ON task_sessions(task);
 ",
    )?;
    // Freeze the calendar day of completion so travel cannot change historical performance.
    let tx = rusqlite::Transaction::new_unchecked(db, rusqlite::TransactionBehavior::Immediate)?;
    if !tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('completions') WHERE name='local_day')",
        [],
        |r| r.get::<_, bool>(0),
    )? {
        tx.execute_batch(
            "ALTER TABLE completions ADD COLUMN local_day TEXT;
            UPDATE completions SET local_day=date(stamp/1000,'unixepoch','localtime');",
        )?;
    }
    tx.execute_batch("CREATE VIEW IF NOT EXISTS task_dates AS
      SELECT a.*, CASE WHEN nullif(due,'') IS NULL THEN period_end
        WHEN period_end IS NULL OR due<period_end THEN due ELSE period_end END deadline
      FROM (SELECT t.*,CASE period WHEN 'Daily' THEN day WHEN 'Weekly' THEN date(day,'+6 days')
        WHEN 'Monthly' THEN date(day,'start of month','+1 month','-1 day')
        WHEN 'Yearly' THEN date(day,'start of year','+1 year','-1 day') END period_end FROM tasks t) a;")?;
    tx.commit()?;
    Ok(())
}

fn rows(db: &Connection, sql: &str, args: impl Params) -> Result<Value> {
    let mut stmt = db.prepare(sql)?;
    let data = stmt
        .query_map(args, |r| r.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(serde_json::from_str(&format!("[{}]", data.join(",")))?)
}
fn step(period: &str) -> Result<&'static str> {
    Ok(match period {
        "Daily" => "+1 day",
        "Weekly" => "+7 days",
        "Monthly" => "+1 month",
        "Yearly" => "+1 year",
        _ => return Err("Invalid period".into()),
    })
}
fn next(db: &Connection, day: &str, period: &str) -> Result<String> {
    Ok(
        db.query_row("SELECT date(?,?)", params![day, step(period)?], |r| {
            r.get(0)
        })?,
    )
}
// Only materialize due occurrences. The last occurrence supplies the next one's defaults.
fn advance(db: &Connection, today: &str) -> Result<()> {
    loop {
        let changed = db.execute(
            "INSERT INTO tasks(title,notes,period,day,due,project,label,goal,series,position)  SELECT
                title,notes,period,s.next,CASE WHEN due<>'' THEN
                date(s.next,'+'||max(0,cast(julianday(due)-julianday(day) as integer))||' days') ELSE ''
                END,project,label,goal,s.id,position  FROM series s JOIN tasks t ON t.id=(SELECT id FROM tasks WHERE
                series=s.id ORDER BY day DESC LIMIT 1)  WHERE s.next<=?1",
            [today],
        )?;
        if changed == 0 {
            break;
        }
        db.execute(
            "UPDATE series SET next=date(next,(SELECT CASE period WHEN 'Daily' THEN '+1 day' WHEN 'Weekly' THEN
                '+7 days' WHEN 'Monthly' THEN '+1 month' ELSE '+1 year' END FROM tasks WHERE series=series.id ORDER
                BY day DESC LIMIT 1)) WHERE next<=?1",
            [today],
        )?;
    }
    Ok(())
}

pub fn execute(db: &mut Connection, v: &Value) -> Result<Value> {
    let text = |k: &str| v[k].as_str().unwrap_or("").trim();
    let num = |k: &str| v[k].as_i64().unwrap_or(0);
    let (day, period, project, label, id, today) = (
        text("day"),
        text("period"),
        text("project"),
        num("label"),
        num("id"),
        text("today"),
    );
    let tx = db.transaction()?;
    let valid = |s: &str| -> bool {
        s.len() == 10
            && tx
                .query_row(
                    "SELECT date(?, '+0 days') IS ? AND ? BETWEEN '1900-01-01' AND '2199-12-31'",
                    [s, s, s],
                    |r| r.get(0),
                )
                .unwrap_or(false)
    };
    if !valid(today) {
        return Err("Invalid current date".into());
    }
    if matches!(text("action"), "list" | "save") {
        if period != "" || text("action") != "save" || v["repeat"] == true {
            step(period)?;
        }
        if !valid(day) || (!text("due").is_empty() && !valid(text("due"))) {
            return Err("Choose a valid date".into());
        }
    }
    if matches!(
        text("action"),
        "list" | "report" | "pending" | "save" | "analytics"
    ) {
        advance(&tx, today)?;
    }
    let mut result = Value::Null;
    match text("action") {
        "save" => {
            let titles: Vec<_> = text("title").lines().map(str::trim).filter(|t| !t.is_empty()).collect();
            if titles.is_empty() || titles.len() > 500 || (id > 0 && titles.len() != 1) {
                return Err("Enter one task per line, up to 500".into());
            }
            if v["repeat"] == true && day < today {
                let count: i64 = tx.query_row("SELECT cast(julianday(?)-julianday(?) as integer)", params![today, day], |r| r.get(0))?;
                let stride = match period {
                    "Weekly" => 7,
                    "Monthly" => 28,
                    "Yearly" => 365,
                    _ => 1,
                };
                if count / stride * titles.len() as i64 > 10000 {
                    return Err("Too many past occurrences. Choose a more recent start date.".into());
                }
            }
            for title in titles {
                let repeating = v["repeat"] == true;
                let mut series = 0;
                if id > 0 {
                    let (old, d, p): (i64, String, String) = tx.query_row("SELECT coalesce(series,0),day,period FROM tasks WHERE id=?", [id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
                    let locked:bool=tx.query_row("SELECT (day<>?2 OR period<>?3 OR due<>?4)
                        AND (coalesce(deadline<?5,0) OR EXISTS(SELECT 1 FROM completions WHERE task=?1)
                        OR EXISTS(SELECT 1 FROM tasks WHERE prior=?1)) FROM task_dates WHERE id=?1",
                        params![id,day,period,text("due"),today],|r|r.get(0))?;
                    if locked {return Err("Historical dates are fixed. Carry unfinished work forward instead.".into())}
                    if old > 0 && repeating && (day != d || period != p) {
                        return Err("Stop repeating before moving this occurrence".into());
                    }
                    if old > 0 && !repeating {
                        stop(&tx, old)?;
                    } else {
                        series = old;
                    }
                }
                if repeating && series == 0 {
                    tx.execute("INSERT INTO series(next) VALUES(?)", [next(&tx, day, period)?])?;
                    series = tx.last_insert_rowid();
                }
                let args = params![title, text("notes"), period, day, text("due"), project, label, num("goal"), series, id];
                tx.execute(
                    if id == 0 {
                        "INSERT INTO tasks(title,notes,period,day,due,project,label,goal,series,position)
                VALUES(?1,?2,?3,?4,?5,?6,?7,?8,nullif(?9,0),(SELECT coalesce(max(position),0)+1 FROM tasks WHERE
                period=?3 AND day=?4)+?10)"
                    } else {
                        "UPDATE tasks SET
                title=?1,notes=?2,period=?3,day=?4,due=?5,project=?6,label=?7,goal=?8,series=nullif(?9,0) WHERE
                id=?10"
                    },
                    args,
                )?;
            }
        }
        "done" => {
            if v["done"] == true {
                tx.execute("INSERT OR IGNORE INTO completions(task,stamp,local_day) SELECT id,?1,?2 FROM tasks WHERE id=?3 AND NOT EXISTS(SELECT 1 FROM tasks WHERE prior=?3)", params![crate::now(),today,id])?;
            } else {
                tx.execute("DELETE FROM completions WHERE task=?", [id])?;
            }
        }
        "delete" => {
            let series: i64 = tx.query_row("SELECT coalesce(series,0) FROM tasks WHERE id=?", [id], |r| r.get(0))?;
            if series > 0 && !tx.query_row("SELECT EXISTS(SELECT 1 FROM tasks WHERE series=? AND id<>?)", [series, id], |r| r.get::<_, bool>(0))? {
                stop(&tx, series)?;
            }
            for sql in ["DELETE FROM task_sessions WHERE task=?", "UPDATE tasks SET goal=0 WHERE goal=?", "DELETE FROM completions WHERE task=?", "DELETE FROM tasks WHERE id=?"] {
                tx.execute(sql, [id])?;
            }
        }
        "carry" => {
            tx.execute(
                "INSERT OR IGNORE INTO tasks(title,notes,period,day,due,project,label,goal,prior,position) SELECT
                title,notes,period,date(day,?1),CASE WHEN due='' THEN '' ELSE date(due,?1,'floor')
                END,project,label,goal,id,position FROM tasks WHERE id=?2 AND series IS NULL AND NOT EXISTS(SELECT 1
                FROM completions WHERE task=?2)",
                params![step(period)?, id],
            )?;
        }
        "move" => {
            let other = num("other");
            tx.execute(
                "WITH ordered AS MATERIALIZED (SELECT id,row_number() OVER(ORDER BY position,id) n FROM tasks WHERE
                day=?1 AND period IN (?2,CASE WHEN ?2='Daily' THEN '' ELSE ?2 END)) UPDATE tasks SET position=(SELECT n FROM ordered WHERE ordered.id=CASE
                tasks.id WHEN ?3 THEN ?4 WHEN ?4 THEN ?3 ELSE tasks.id END) WHERE day=?1 AND period IN (?2,CASE WHEN ?2='Daily' THEN '' ELSE ?2 END)",
                params![day, period, id, other],
            )?;
        }
        "label" => {
            if text("name").is_empty() {
                return Err("Enter a category".into());
            }
            if id == 0 {
                tx.execute("INSERT INTO labels(name) VALUES(?)", [text("name")])?;
                result = json!(tx.last_insert_rowid());
            } else {
                tx.execute("UPDATE labels SET name=? WHERE id=?", params![text("name"), id])?;
            }
        }
        "clearLabels" if v["confirmed"]==true => {
            tx.execute_batch("UPDATE tasks SET label=0 WHERE label<>0;
                UPDATE project_info SET label=0 WHERE label<>0;
                DELETE FROM labels;")?;
        }
        "removeLabel" => {
            for sql in ["UPDATE tasks SET label=0 WHERE label=?", "UPDATE project_info SET label=0 WHERE label=?", "DELETE FROM labels WHERE id=?"] {
                tx.execute(sql, [id])?;
            }
        }
        "info" => {
            if !text("target").is_empty() && text("target") < text("start") {
                return Err("Target precedes start".into());
            }
            tx.execute("INSERT OR REPLACE INTO project_info VALUES(?,?,?,?,?)", params![project, label, text("notes"), text("start"), text("target")])?;
        }
        "link" => {
            tx.execute("INSERT OR REPLACE INTO task_sessions SELECT ?,id FROM tasks WHERE id=?", params![text("session"), id])?;
        }
        "pending" => {
            result = rows(
                &tx,
                "SELECT json_object('id',id,'title',title,'project',project,'day',day) FROM tasks t LEFT JOIN
                completions c ON c.task=id WHERE c.task IS NULL AND day<=? AND NOT EXISTS(SELECT 1 FROM tasks b
                WHERE b.prior=t.id) ORDER BY day DESC,id DESC LIMIT 500",
                [today],
            )?
        }
        "analytics" => {
            let (first,last)=(text("first"),text("last"));
            if !valid(first)||!valid(last)||first>last{return Err("Choose a valid date range".into())}
            // One assignment per carry chain in the range. Its first deadline remains authoritative.
            let groups=rows(&tx,include_str!("task-progress.sql"),params![first,last,today,project,label])?;
            result=json!({"groups":groups,"labels":rows(&tx,"SELECT json_object('id',id,'name',name) FROM labels ORDER BY name",[])?});
        }
        "report" => {
            result = rows(
                &tx,
                "SELECT json_object('project',project,'total',count(*),'done',count(c.task)) FROM tasks LEFT JOIN
                completions c ON c.task=id WHERE day BETWEEN ? AND ? GROUP BY project",
                [text("first"), text("last")],
            )?
        }
        "list" => {
            let tasks = rows(
                &tx,
                "SELECT
                json_object('id',id,'title',title,'notes',notes,'period',CASE WHEN period='' THEN 'Daily' ELSE period END,'unscheduled',period='','day',day,'due',due,'project',project,'label',label,'goal',goal,'repeat',coalesce(series,0),'done',stamp,'completedDay',local_day,'deadline',deadline,
                'status',CASE WHEN stamp IS NOT NULL THEN CASE WHEN local_day>deadline THEN 'Completed late' ELSE 'Done' END
                WHEN deadline<?5 THEN 'Not done' ELSE 'Pending' END,'carried',EXISTS(SELECT
                1 FROM tasks b WHERE b.prior=t.id),'sessions',(SELECT count(*) FROM task_sessions WHERE task=t.id))
                FROM task_dates t LEFT JOIN completions c ON c.task=id WHERE period IN (?1,CASE WHEN ?1='Daily' THEN '' ELSE ?1 END) AND day=?2 AND (?3='' OR
                project=?3) AND (?4=0 OR label=?4) ORDER BY position,id",
                params![period, day, project, label,today],
            )?;
            result = json!({"tasks":tasks,
 "daily":rows(&tx,"SELECT json_object('total',count(*),'done',count(c.task)) FROM tasks t LEFT JOIN completions c ON
                c.task=id WHERE NOT EXISTS(SELECT 1 FROM tasks b WHERE b.prior=t.id AND b.day BETWEEN ?1 AND ?2
                AND (?3='' OR b.project=?3) AND (?4=0 OR b.label=?4))
                AND period IN ('Daily','') AND day BETWEEN ?1 AND ?2 AND (?3='' OR project=?3) AND (?4=0 OR
                label=?4)",params![day,text("last"),project,label])?,
 "labels":rows(&tx,"SELECT json_object('id',id,'name',name) FROM labels ORDER BY name",[])?,
 "info":rows(&tx,"SELECT json_object('label',label,'start',start,'target',target,'notes',notes) FROM project_info
                WHERE project=?",[project])?,
 "goals":rows(&tx,"SELECT json_object('id',id,'title',title,'period',period,'day',day) FROM tasks WHERE
                period NOT IN ('Daily','') AND (id IN (SELECT goal FROM tasks WHERE day=?1) OR (day<=?2 AND date(day,CASE
                period WHEN 'Weekly' THEN '+7 days' WHEN 'Monthly' THEN '+1 month' ELSE '+1 year' END)>?2)) ORDER BY
                day DESC",params![day,text("anchor")])?,
 "late":rows(&tx,"SELECT json_object('id',id,'day',day,'title',title,'period',CASE WHEN period='' THEN 'Daily' ELSE period END) FROM task_dates t
                LEFT JOIN completions c ON c.task=id WHERE deadline<?1 AND c.task IS NULL
                AND (?2='' OR project=?2) AND (?3=0 OR label=?3)
                AND NOT EXISTS(SELECT 1 FROM tasks b WHERE b.prior=t.id)
                ORDER BY day DESC,id DESC LIMIT 21 OFFSET ?4",params![today,project,label,num("offset")])?});
        }
        _ => return Err("Unknown task action".into()),
    }
    tx.commit()?;
    Ok(result)
}
fn stop(db: &Connection, id: i64) -> Result<()> {
    db.execute("UPDATE tasks SET series=NULL WHERE series=?", [id])?;
    db.execute("DELETE FROM series WHERE id=?", [id])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn period_history() -> Result<()> {
        let mut db = Connection::open_in_memory()?;
        crate::setup(&db)?;
        db.execute(
            "INSERT INTO usage(source,name,start,end) VALUES('app','editor',1,2)",
            [],
        )?;
        crate::setup(&db)?;
        let mut q = json!({"action":"save","today":"2026-02-01","period":"Daily","day":"2026-02-01","title":"one\ntwo","project":"alpha","repeat":true});
        execute(&mut db, &q)?;
        execute(
            &mut db,
            &json!({"action":"done","today":"2026-02-01","id":1,"done":true}),
        )?;
        q["action"] = json!("list");
        q["today"] = json!("2026-02-04");
        let a = execute(&mut db, &q)?;
        assert_eq!(a["tasks"][0]["title"], "one");
        assert!(a["tasks"][0]["done"].is_number());
        q["day"] = q["today"].clone();
        let b = execute(&mut db, &q)?;
        assert_eq!(b["tasks"].as_array().unwrap().len(), 2);
        assert!(b["tasks"][0]["done"].is_null());
        assert_eq!(b["late"].as_array().unwrap().len(), 5);
        q["project"] = json!("other");
        assert_eq!(execute(&mut db, &q)?["tasks"], json!([]));
        assert_eq!(
            db.query_row("SELECT count(*) FROM usage", [], |r| r.get::<_, i64>(0))?,
            1
        );
        Ok(())
    }
    #[test]
    fn carry_once_and_move() -> Result<()> {
        let mut db = Connection::open_in_memory()?;
        crate::setup(&db)?;
        let mut q = json!({"action":"save","today":"2026-12-01","period":"Monthly","day":"2026-12-01","title":"A\nB"});
        execute(&mut db, &q)?;
        q["action"] = json!("move");
        q["id"] = json!(1);
        q["other"] = json!(2);
        execute(&mut db, &q)?;
        q["action"] = json!("carry");
        execute(&mut db, &q)?;
        execute(&mut db, &q)?;
        q["action"] = json!("list");
        let a = execute(&mut db, &q)?;
        assert_eq!(a["tasks"][1]["carried"], 1);
        q["day"] = json!("2027-01-01");
        assert_eq!(execute(&mut db, &q)?["tasks"].as_array().unwrap().len(), 1);
        Ok(())
    }

    #[test]
    fn expiry_after_shutdown_and_late_history() -> Result<()> {
        let mut db = Connection::open_in_memory()?;
        crate::setup(&db)?;
        for (period, day, end, tomorrow, due) in [
            (
                "Daily",
                "2024-02-29",
                "2024-02-29",
                "2024-03-01",
                "2024-03-06",
            ),
            ("Weekly", "2024-02-26", "2024-03-03", "2024-03-04", ""),
            ("Monthly", "2024-02-01", "2024-02-29", "2024-03-01", ""),
            ("Yearly", "2024-01-01", "2024-12-31", "2025-01-01", ""),
            (
                "Yearly",
                "2025-01-01",
                "2025-04-10",
                "2025-04-11",
                "2025-04-10",
            ),
            ("", "2026-02-01", "2026-02-01", "2026-12-31", ""),
        ] {
            let mut q = json!({"action":"save","today":day,"title":"Task","period":period,"day":day,"due":due});
            execute(&mut db, &q)?;
            let id = db.last_insert_rowid();
            if period == "" {
                q["period"] = json!("Daily");
            }
            q["action"] = json!("list");
            q["today"] = json!(end);
            assert_eq!(execute(&mut db, &q)?["tasks"][0]["status"], "Pending");
            crate::setup(&db)?;
            q["today"] = json!(tomorrow);
            let after = execute(&mut db, &q)?;
            if period == "" {
                assert_eq!(after["tasks"][0]["status"], "Pending");
                continue;
            }
            assert_eq!(after["tasks"][0]["status"], "Not done");
            execute(
                &mut db,
                &json!({"action":"done","today":tomorrow,"id":id,"done":true}),
            )?;
            q["today"] = json!(day);
            let history = execute(&mut db, &q)?;
            assert_eq!(history["tasks"][0]["status"], "Completed late");
            assert_eq!(history["tasks"][0]["completedDay"], tomorrow);
            assert_eq!(history["tasks"][0]["deadline"], end);
        }
        Ok(())
    }
    #[test]
    fn carried_report_and_archive() -> Result<()> {
        let mut db = Connection::open_in_memory()?;
        crate::setup(&db)?;
        let today = "2026-04-01";
        execute(
            &mut db,
            &json!({"action":"label","today":today,"name":"Code"}),
        )?;
        execute(
            &mut db,
            &json!({"action":"save","today":today,"day":today,"period":"Daily","title":"one\ntwo","project":"p","label":1}),
        )?;
        execute(
            &mut db,
            &json!({"action":"carry","today":today,"period":"Daily","id":1}),
        )?;
        execute(
            &mut db,
            &json!({"action":"done","today":"2026-04-02","id":3,"done":true}),
        )?;
        let mut report = json!({"action":"analytics","today":"2026-04-03","first":today,"last":"2026-04-30","project":"p","label":1});
        let before = execute(&mut db, &report)?;
        assert_eq!(
            before["groups"],
            json!([{"day":today,"project":"p","label":1,"total":2,"done":1,"late":1,"missed":1}])
        );
        report["last"] = json!(today);
        assert_eq!(execute(&mut db, &report)?["groups"][0]["missed"], 2);
        report["last"] = json!("2026-04-30");
        let backup = crate::policy::backup(&mut db)?;
        execute(&mut db, &json!({"action":"delete","today":today,"id":3}))?;
        crate::policy::restore(&mut db, &backup, false)?;
        assert_ne!(execute(&mut db, &report)?, before);
        crate::policy::restore(&mut db, &backup, true)?;
        assert_eq!(execute(&mut db, &report)?, before);
        let mut old: Value = serde_json::from_str(&backup)?;
        old["planner"]["tasks"][0][3] = json!("bad");
        assert!(crate::policy::restore(&mut db, &old.to_string(), true).is_err());
        old.as_object_mut().unwrap().remove("planner");
        crate::policy::restore(&mut db, &old.to_string(), true)?;
        assert_eq!(execute(&mut db, &report)?, before);
        Ok(())
    }

    #[test]
    fn upgrades_legacy_stamps_and_round_trips_series_without_duplicate_occurrences() -> Result<()> {
        let mut db = Connection::open_in_memory()?;
        db.execute_batch(
            "CREATE TABLE completions(task INTEGER PRIMARY KEY,stamp INTEGER NOT NULL);
            INSERT INTO completions VALUES(1,1720000000000);",
        )?;
        crate::setup(&db)?;
        let day = "2024-07-03";
        execute(
            &mut db,
            &json!({"action":"save","day":day,"today":day,"period":"Daily","title":"Read","repeat":true}),
        )?;
        execute(
            &mut db,
            &json!({"action":"info","today":day,"project":"a","start":day,"notes":"Work"}),
        )?;
        execute(
            &mut db,
            &json!({"action":"link","today":day,"session":"timer","id":1}),
        )?;
        let q =
            json!({"action":"list","day":day,"today":"2024-07-06","period":"Daily","project":""});
        let list = execute(&mut db, &q)?;
        assert!(list["tasks"][0]["completedDay"].is_string());
        assert_eq!(list["tasks"][0]["done"], 1720000000000_i64);
        let backup = crate::policy::backup(&mut db)?;
        let mut fresh = Connection::open_in_memory()?;
        crate::setup(&fresh)?;
        crate::policy::restore(&mut fresh, &backup, true)?;
        assert_eq!(execute(&mut fresh, &q)?, list);
        let later = execute(
            &mut fresh,
            &json!({"action":"list","day":"2024-07-07","today":"2024-07-07","period":"Daily"}),
        )?;
        assert_eq!(later["tasks"][0]["status"], "Pending");
        assert_eq!(later["late"].as_array().unwrap().len(), 3);
        assert_eq!(
            fresh.query_row(
                "SELECT notes FROM project_info WHERE project='a'",
                [],
                |r| r.get::<_, String>(0)
            )?,
            "Work"
        );
        Ok(())
    }
}
