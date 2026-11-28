//! Validates the JSON an AI chatbot produced from a syllabus.
//! Valid items come back normalized; bad ones become human-readable errors,
//! so the preview can show both and let the user import what's good.

use crate::parse_date;
use serde::{Deserialize, Serialize};

const KINDS: [&str; 5] = ["exam", "assignment", "reading", "project", "other"];

#[derive(Deserialize)]
struct RawDoc {
    version: u32,
    courses: Vec<RawCourse>,
}

#[derive(Deserialize)]
struct RawCourse {
    code: String,
    name: String,
    #[serde(default)]
    items: Vec<RawItem>,
}

#[derive(Deserialize)]
struct RawItem {
    kind: String,
    title: String,
    due: String,
    est_hours: f64,
    difficulty: f64,
    #[serde(default)]
    notes: Option<String>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Course {
    pub code: String,
    pub name: String,
    pub items: Vec<Item>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Item {
    pub kind: String,
    pub title: String,
    /// Local "YYYY-MM-DDTHH:MM"; 23:59 when the source gave only a date.
    pub due: String,
    pub est_minutes: u32,
    pub difficulty: u8,
    pub notes: Option<String>,
}

#[derive(Serialize, Debug, Default)]
pub struct ImportResult {
    pub courses: Vec<Course>,
    pub errors: Vec<String>,
}

pub fn validate(text: &str) -> ImportResult {
    let mut out = ImportResult::default();
    // Chatbots wrap JSON in ``` fences and chatter; take the outermost object.
    let (Some(a), Some(b)) = (text.find('{'), text.rfind('}')) else {
        out.errors.push("No JSON object found. Paste the AI's full reply.".into());
        return out;
    };
    let doc: RawDoc = match serde_json::from_str(&text[a..=b]) {
        Ok(d) => d,
        Err(e) => {
            out.errors.push(format!("Couldn't read the JSON: {e}"));
            return out;
        }
    };
    if doc.version != 1 {
        out.errors.push(format!("Unsupported version {} (expected 1).", doc.version));
        return out;
    }
    if doc.courses.is_empty() {
        out.errors.push("No courses found.".into());
    }

    for (ci, c) in doc.courses.into_iter().enumerate() {
        let code = c.code.trim().to_string();
        if code.is_empty() {
            out.errors.push(format!("Course {}: missing code.", ci + 1));
            continue;
        }
        let mut items = vec![];
        for (ii, it) in c.items.into_iter().enumerate() {
            match check_item(it) {
                Ok(item) => items.push(item),
                Err(e) => out.errors.push(format!("{code}, item {}: {e}", ii + 1)),
            }
        }
        let name = match c.name.trim() {
            "" => code.clone(),
            n => n.to_string(),
        };
        out.courses.push(Course { code, name, items });
    }
    out
}

fn check_item(it: RawItem) -> Result<Item, String> {
    let title = it.title.trim().to_string();
    if title.is_empty() {
        return Err("missing title".into());
    }
    let label = |msg: String| format!("({title}) {msg}");

    let kind = it.kind.trim().to_lowercase();
    if !KINDS.contains(&kind.as_str()) {
        return Err(label(format!("kind must be one of {}, got {:?}", KINDS.join(", "), it.kind)));
    }
    let due = normalize_due(it.due.trim()).ok_or_else(|| {
        label(format!("due must look like 2026-10-14 or 2026-10-14T18:00, got {:?}", it.due))
    })?;
    let est_minutes = (it.est_hours * 60.0).round();
    if !(1.0..=60_000.0).contains(&est_minutes) {
        return Err(label(format!("est_hours must be between 0.02 and 1000, got {}", it.est_hours)));
    }
    if it.difficulty.fract() != 0.0 || !(1.0..=5.0).contains(&it.difficulty) {
        return Err(label(format!("difficulty must be a whole number 1–5, got {}", it.difficulty)));
    }
    let notes = it.notes.map(|n| n.trim().to_string()).filter(|n| !n.is_empty());

    Ok(Item { kind, title, due, est_minutes: est_minutes as u32, difficulty: it.difficulty as u8, notes })
}

fn normalize_due(s: &str) -> Option<String> {
    let (date, time) = match s.split_once(['T', ' ']) {
        Some((d, t)) => (d, t),
        None => (s, "23:59"),
    };
    parse_date(date)?;
    let mut parts = time.split(':');
    let h: u32 = parts.next()?.parse().ok()?;
    let m: u32 = parts.next()?.parse().ok()?;
    let sec_ok = parts.next().is_none_or(|sec| sec.parse::<u32>().is_ok_and(|v| v < 60));
    (h < 24 && m < 60 && sec_ok && parts.next().is_none()).then(|| format!("{date}T{h:02}:{m:02}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const GOOD: &str = r#"{"version":1,"courses":[{"code":"MATH 221","name":"Linear Algebra",
        "items":[{"kind":"Exam","title":"Midterm 1","due":"2026-10-14T18:00","est_hours":10,"difficulty":4,"notes":"Ch 1–4"},
                 {"kind":"reading","title":"Ch 5","due":"2026-10-20","est_hours":1.5,"difficulty":2}]}]}"#;

    #[test]
    fn accepts_clean_and_fenced_json() {
        let fenced = format!("Sure! Here's your plan:\n```json\n{GOOD}\n```\nGood luck!");
        for text in [GOOD, fenced.as_str()] {
            let r = validate(text);
            assert!(r.errors.is_empty(), "{:?}", r.errors);
            let items = &r.courses[0].items;
            assert_eq!(items.len(), 2);
            assert_eq!(items[0].kind, "exam");
            assert_eq!(items[0].est_minutes, 600);
            assert_eq!(items[1].due, "2026-10-20T23:59");
            assert_eq!(items[1].est_minutes, 90);
            assert_eq!(items[1].notes, None);
        }
    }

    #[test]
    fn reports_bad_items_but_keeps_good_ones() {
        let text = GOOD
            .replace(r#""difficulty":4"#, r#""difficulty":7"#)
            .replace("2026-10-20", "2026-13-20");
        let r = validate(&text);
        assert_eq!(r.courses[0].items.len(), 0);
        assert_eq!(r.errors.len(), 2);
        assert!(r.errors[0].contains("MATH 221, item 1") && r.errors[0].contains("difficulty"));
        assert!(r.errors[1].contains("item 2") && r.errors[1].contains("due"));

        let r = validate(&GOOD.replace("Exam", "quiz"));
        assert!(r.errors[0].contains("kind"));
    }

    #[test]
    fn rejects_garbage() {
        assert!(validate("no json here").errors[0].contains("No JSON"));
        assert!(validate("{ not json }").errors[0].contains("Couldn't read"));
        assert!(validate(r#"{"version":2,"courses":[]}"#).errors[0].contains("version"));
        assert!(validate(r#"{"version":1,"courses":[]}"#).errors[0].contains("No courses"));
        for bad in ["2026-10-14T25:00", "2026-10-14T18", "2026-10-14T18:00:00:00", "Oct 14"] {
            assert_eq!(normalize_due(bad), None, "{bad}");
        }
        assert_eq!(normalize_due("2026-10-14 08:05:30").as_deref(), Some("2026-10-14T08:05"));
    }
}
