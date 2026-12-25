use crate::Result;
use rusqlite::{params_from_iter, types::Value as Cell, Connection};
use serde_json::Value;

// Only these tables and columns can cross the archive boundary. Never use SQL from a file.
const TABLES: [(&str, &str, &str); 6] = [
    ("labels", "id,name", "is"),
    ("project_info", "project,label,notes,start,target", "sisss"),
    ("series", "id,next", "is"),
    (
        "tasks",
        "id,title,notes,period,day,due,project,label,goal,series,prior,position",
        "issssssiiIIi",
    ),
    ("completions", "task,stamp,local_day", "iis"),
    ("task_sessions", "session,task", "si"),
];

pub fn export(db: &Connection) -> Result<Value> {
    let mut out = serde_json::Map::new();
    for (name, cols, _) in TABLES {
        let json: String = db.query_row(
            &format!("SELECT json_group_array(json_array({cols})) FROM {name}"),
            [],
            |r| r.get(0),
        )?;
        out.insert(name.into(), serde_json::from_str(&json)?);
    }
    Ok(Value::Object(out))
}

pub fn import(db: &Connection, archive: &Value) -> Result<()> {
    if archive.as_object().map(|a| a.len()) != Some(TABLES.len()) {
        return Err("Incomplete planner backup".into());
    }
    for (name, cols, types) in TABLES {
        let data = archive[name].as_array().ok_or("Invalid planner table")?;
        db.execute(&format!("DELETE FROM {name}"), [])?;
        let placeholders = vec!["?"; types.len()].join(",");
        let mut insert = db.prepare(&format!(
            "INSERT INTO {name}({cols}) VALUES({placeholders})"
        ))?;
        for item in data {
            let values = item
                .as_array()
                .filter(|a| a.len() == types.len())
                .ok_or("Invalid planner row")?;
            let mut cells = Vec::with_capacity(types.len());
            for (v, kind) in values.iter().zip(types.bytes()) {
                cells.push(match kind {
                    b's' => Cell::Text(v.as_str().ok_or("Invalid planner text")?.into()),
                    b'I' if v.is_null() => Cell::Null,
                    _ => Cell::Integer(v.as_i64().ok_or("Invalid planner number")?),
                });
            }
            insert.execute(params_from_iter(cells))?;
        }
    }
    let invalid:bool=db.query_row("SELECT EXISTS(
 SELECT 1 FROM tasks WHERE id<=0 OR title='' OR period NOT IN ('Daily','Weekly','Monthly','Yearly','')
 OR date(day,'+0 days') IS NOT day OR (period='' AND series IS NOT NULL)
 OR (due<>'' AND date(due,'+0 days') IS NOT due) OR prior>=id
 OR (series IS NOT NULL AND series NOT IN (SELECT id FROM series))
 UNION ALL SELECT 1 FROM series s WHERE date(next,'+0 days') IS NOT next
 OR NOT EXISTS(SELECT 1 FROM tasks WHERE series=s.id)
 OR next<=(SELECT max(day) FROM tasks WHERE series=s.id)
 UNION ALL SELECT 1 FROM completions WHERE stamp<=0 OR date(local_day,'+0 days') IS NOT local_day OR task NOT IN (SELECT id FROM tasks)
 UNION ALL SELECT 1 FROM task_sessions WHERE task NOT IN (SELECT id FROM tasks))",[],|r|r.get(0))?;
    if invalid {
        return Err("Invalid planner dates or links".into());
    }
    Ok(())
}
