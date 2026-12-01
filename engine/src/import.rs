//! Validates the JSON an AI chatbot produced from a syllabus.
//! Valid items come back normalized; bad ones become human-readable errors,
//! so the preview can show both and let the user import what's good.
//!
//! Version 2 adds, per item: `ref` (a name other items can point at), `branch` (a lane of work
//! inside the course), `after` (refs it waits for, in any course) and `subtasks` (pieces whose
//! hours add up to the item's). Version 1 files (none of those) are still accepted.

use crate::parse_date;
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::{hash_map::Entry, HashMap};

const KINDS: [&str; 5] = ["exam", "assignment", "reading", "project", "other"];
const MAX_SUBTASKS: usize = 60;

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

/// "after": "lab3" and "after": ["lab3", "lab4"] both mean what they say.
fn one_or_many<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<String>, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Either {
        One(String),
        Many(Vec<String>),
    }
    Ok(match Either::deserialize(d)? {
        Either::One(s) => vec![s],
        Either::Many(v) => v,
    })
}

#[derive(Deserialize)]
struct RawItem {
    kind: String,
    title: String,
    due: String,
    /// Required unless there are subtasks (then it's their sum and this is ignored).
    #[serde(default)]
    est_hours: Option<f64>,
    difficulty: f64,
    #[serde(default)]
    notes: Option<String>,
    #[serde(default, rename = "ref")]
    name: Option<String>,
    #[serde(default)]
    branch: Option<String>,
    #[serde(default, deserialize_with = "one_or_many")]
    after: Vec<String>,
    #[serde(default)]
    subtasks: Vec<RawSubtask>,
}

#[derive(Deserialize)]
struct RawSubtask {
    title: String,
    est_hours: f64,
    #[serde(default)]
    due: Option<String>,
    #[serde(default)]
    difficulty: Option<f64>,
    /// A name other items and subtasks can point at (the same names as the items' refs).
    #[serde(default, rename = "ref")]
    name: Option<String>,
    /// Refs of items or subtasks this comes after: lecture 3 after lecture 2, problems after the lecture.
    #[serde(default, deserialize_with = "one_or_many")]
    after: Vec<String>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Course {
    pub code: String,
    pub name: String,
    pub items: Vec<Item>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Subtask {
    pub title: String,
    /// Local "YYYY-MM-DDTHH:MM"; the parent's when not given.
    pub due: String,
    pub est_minutes: u32,
    pub difficulty: u8,
    /// Lowercase name other items and subtasks point at with `after`.
    #[serde(rename = "ref")]
    pub name: Option<String>,
    /// Refs this comes after (all of them exist in this document).
    pub after: Vec<String>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Item {
    pub kind: String,
    pub title: String,
    /// Local "YYYY-MM-DDTHH:MM"; 23:59 when the source gave only a date.
    pub due: String,
    /// With subtasks: their total.
    pub est_minutes: u32,
    pub difficulty: u8,
    pub notes: Option<String>,
    /// Lowercase name other items point at with `after`.
    #[serde(rename = "ref")]
    pub name: Option<String>,
    pub branch: Option<String>,
    /// Refs of the items this waits for (all of them exist in this document).
    pub after: Vec<String>,
    pub subtasks: Vec<Subtask>,
}

/// Something wrong with the reply (an error) or fixed in it (a warning), as a code the page turns
/// into a sentence in the student's language (`imp_issue_<code>`), plus the values to put in it.
/// Where it happened is in the arguments: `course`, the item's number `n` and its `title`, and for
/// a subtask its number `sub`.
#[derive(Serialize, Debug, PartialEq, Clone)]
pub struct Issue {
    pub code: &'static str,
    pub args: HashMap<&'static str, String>,
}

fn issue(code: &'static str, args: &[(&'static str, String)]) -> Issue {
    Issue { code, args: args.iter().cloned().collect() }
}

impl Issue {
    /// Says where it happened: the course code, the item's number and (when it has one) its title.
    fn at(mut self, course: &str, n: usize, title: &str) -> Self {
        self.args.insert("course", course.to_string());
        self.args.insert("n", n.to_string());
        if !title.is_empty() {
            self.args.insert("title", title.to_string());
        }
        self
    }

    fn with(mut self, key: &'static str, value: String) -> Self {
        self.args.insert(key, value);
        self
    }
}

#[derive(Serialize, Debug, Default)]
pub struct ImportResult {
    pub courses: Vec<Course>,
    /// Things that stopped an item or piece from being imported.
    pub errors: Vec<Issue>,
    /// Things that were fixed or dropped on the way, with the rest imported.
    pub warnings: Vec<Issue>,
}

pub fn validate(text: &str) -> ImportResult {
    let mut out = ImportResult::default();
    // Chatbots wrap JSON in ``` fences and chatter; take the outermost object.
    let (Some(a), Some(b)) = (text.find('{'), text.rfind('}')) else {
        out.errors.push(issue("no_json", &[]));
        return out;
    };
    let doc: RawDoc = match serde_json::from_str(&text[a..=b]) {
        Ok(d) => d,
        Err(e) => {
            out.errors.push(issue("bad_json", &[("reason", e.to_string())]));
            return out;
        }
    };
    if !(1..=2).contains(&doc.version) {
        out.errors.push(issue("bad_version", &[("version", doc.version.to_string())]));
        return out;
    }
    if doc.courses.is_empty() {
        out.errors.push(issue("no_courses", &[]));
    }

    for (ci, c) in doc.courses.into_iter().enumerate() {
        let code = c.code.trim().to_string();
        if code.is_empty() {
            out.errors.push(issue("course_no_code", &[("n", (ci + 1).to_string())]));
            continue;
        }
        let mut items = vec![];
        for (ii, it) in c.items.into_iter().enumerate() {
            match check_item(it, &mut out.errors, &mut out.warnings, &code, ii + 1) {
                Ok(item) => items.push(item),
                Err(e) => out.errors.push(e),
            }
        }
        let name = match c.name.trim() {
            "" => code.clone(),
            n => n.to_string(),
        };
        out.courses.push(Course { code, name, items });
    }
    resolve_refs(&mut out);
    out
}

/// Where an item or one of its subtasks sits in the result.
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
struct At {
    course: usize,
    item: usize,
    sub: Option<usize>,
}

fn title_of(out: &ImportResult, n: At) -> String {
    let it = &out.courses[n.course].items[n.item];
    match n.sub {
        None => it.title.clone(),
        Some(s) => it.subtasks[s].title.clone(),
    }
}

/// The ref and the waits of an item or subtask.
fn slot(out: &mut ImportResult, n: At) -> (&mut Option<String>, &mut Vec<String>) {
    let it = &mut out.courses[n.course].items[n.item];
    match n.sub {
        None => (&mut it.name, &mut it.after),
        Some(s) => {
            let sub = &mut it.subtasks[s];
            (&mut sub.name, &mut sub.after)
        }
    }
}

/// Makes every `after` (on items and subtasks) point at a real, unique ref, and drops waits that
/// form loops. An item and its own subtasks share one parent already, so waiting between them is
/// meaningless and dropped too.
fn resolve_refs(out: &mut ImportResult) {
    let mut nodes: Vec<At> = vec![];
    for (course, c) in out.courses.iter().enumerate() {
        for (item, it) in c.items.iter().enumerate() {
            nodes.push(At { course, item, sub: None });
            nodes.extend((0..it.subtasks.len()).map(|s| At { course, item, sub: Some(s) }));
        }
    }

    let mut at: HashMap<String, At> = HashMap::new();
    for &n in &nodes {
        let title = title_of(out, n);
        let Some(name) = slot(out, n).0.clone() else { continue };
        match at.entry(name) {
            Entry::Occupied(taken) => {
                out.warnings.push(issue("ref_twice", &[("title", title), ("ref", taken.key().clone())]));
                *slot(out, n).0 = None;
            }
            Entry::Vacant(free) => {
                free.insert(n);
            }
        }
    }

    for &n in &nodes {
        let title = title_of(out, n);
        let (own, after) = {
            let (own, after) = slot(out, n);
            (own.clone(), std::mem::take(after))
        };
        let mut kept: Vec<String> = vec![];
        for r in after {
            let why = match at.get(&r) {
                _ if own.as_ref() == Some(&r) => Some("after_self"),
                None => Some("after_missing"),
                Some(g) if g.course == n.course && g.item == n.item && g.sub.is_none() != n.sub.is_none() => Some("after_same_item"),
                Some(_) => None,
            };
            match why {
                Some(code) => out.warnings.push(issue(code, &[("title", title.clone()), ("ref", r)])),
                None if !kept.contains(&r) => kept.push(r),
                None => {}
            }
        }
        *slot(out, n).1 = kept;
    }

    // loops: peel what waits on nothing / what nothing waits on; the rest are in loops
    let index: HashMap<At, usize> = nodes.iter().enumerate().map(|(i, k)| (*k, i)).collect();
    let deps: Vec<Vec<usize>> = nodes
        .iter()
        .map(|&n| {
            let after = slot(out, n).1.clone();
            after.iter().filter_map(|r| at.get(r)).map(|k| index[k]).collect()
        })
        .collect();
    let looped = crate::schedule::in_loops(&deps);
    for (i, &n) in nodes.iter().enumerate() {
        if !looped[i] {
            continue;
        }
        let title = title_of(out, n);
        let after = slot(out, n).1;
        let before = after.len();
        after.retain(|r| !at.get(r).is_some_and(|k| looped[index[k]]));
        if after.len() != before {
            out.warnings.push(issue("loop", &[("title", title)]));
        }
    }
}

fn check_item(it: RawItem, errors: &mut Vec<Issue>, warnings: &mut Vec<Issue>, code: &str, n: usize) -> Result<Item, Issue> {
    let title = it.title.trim().to_string();
    if title.is_empty() {
        return Err(issue("item_no_title", &[]).at(code, n, ""));
    }
    // every problem with this item says which course, item number and title it is about
    let at = |i: Issue| i.at(code, n, &title);

    let kind = it.kind.trim().to_lowercase();
    if !KINDS.contains(&kind.as_str()) {
        return Err(at(issue("bad_kind", &[("got", it.kind.clone())])));
    }
    let due = normalize_due(it.due.trim()).ok_or_else(|| at(issue("bad_due", &[("got", it.due.clone())])))?;
    if it.difficulty.fract() != 0.0 || !(1.0..=5.0).contains(&it.difficulty) {
        return Err(at(issue("bad_difficulty", &[("got", it.difficulty.to_string())])));
    }
    let difficulty = it.difficulty as u8;
    let notes = it.notes.map(|n| n.trim().to_string()).filter(|n| !n.is_empty());
    let name = it.name.map(|r| r.trim().to_lowercase()).filter(|r| !r.is_empty());
    let branch = it.branch.map(|b| b.trim().chars().take(40).collect::<String>()).filter(|b| !b.is_empty());
    let after: Vec<String> = it.after.iter().map(|r| r.trim().to_lowercase()).filter(|r| !r.is_empty()).collect();

    let mut subtasks = vec![];
    if it.subtasks.len() > MAX_SUBTASKS {
        warnings.push(at(issue("subtasks_cut", &[("max", MAX_SUBTASKS.to_string())])));
    }
    for (si, s) in it.subtasks.into_iter().take(MAX_SUBTASKS).enumerate() {
        match check_subtask(s, &due, difficulty) {
            Ok(s) => {
                if s.due > due {
                    warnings.push(at(issue("sub_after_parent", &[("sub_title", s.title.clone())])));
                }
                subtasks.push(s)
            }
            Err(e) => errors.push(at(e).with("sub", (si + 1).to_string())),
        }
    }

    let est_minutes = if subtasks.is_empty() {
        let hours = it.est_hours.ok_or_else(|| at(issue("hours_required", &[])))?;
        let m = (hours * 60.0).round();
        if !(1.0..=60_000.0).contains(&m) {
            return Err(at(issue("bad_hours", &[("got", hours.to_string())])));
        }
        m as u32
    } else {
        subtasks.iter().map(|s| s.est_minutes).sum()
    };

    Ok(Item { kind, title, due, est_minutes, difficulty, notes, name, branch, after, subtasks })
}

fn check_subtask(s: RawSubtask, parent_due: &str, parent_difficulty: u8) -> Result<Subtask, Issue> {
    let title = s.title.trim().to_string();
    if title.is_empty() {
        return Err(issue("sub_no_title", &[]));
    }
    let bad = |code: &'static str, got: String| issue(code, &[("sub_title", title.clone()), ("got", got)]);
    let due = match s.due.as_deref().map(str::trim).filter(|d| !d.is_empty()) {
        Some(d) => normalize_due(d).ok_or_else(|| bad("sub_bad_due", d.to_string()))?,
        None => parent_due.to_string(),
    };
    let m = (s.est_hours * 60.0).round();
    if !(1.0..=12_000.0).contains(&m) {
        return Err(bad("sub_bad_hours", s.est_hours.to_string()));
    }
    let difficulty = match s.difficulty {
        None => parent_difficulty,
        Some(d) if d.fract() == 0.0 && (1.0..=5.0).contains(&d) => d as u8,
        Some(d) => return Err(bad("sub_bad_difficulty", d.to_string())),
    };
    let name = s.name.map(|r| r.trim().to_lowercase()).filter(|r| !r.is_empty());
    let after = s.after.iter().map(|r| r.trim().to_lowercase()).filter(|r| !r.is_empty()).collect();
    Ok(Subtask { title, due, est_minutes: m as u32, difficulty, name, after })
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

    fn codes(v: &[Issue]) -> Vec<&'static str> {
        v.iter().map(|i| i.code).collect()
    }

    const GOOD: &str = r#"{"version":1,"courses":[{"code":"MATH 221","name":"Linear Algebra",
        "items":[{"kind":"Exam","title":"Midterm 1","due":"2026-10-14T18:00","est_hours":10,"difficulty":4,"notes":"Ch 1–4"},
                 {"kind":"reading","title":"Ch 5","due":"2026-10-20","est_hours":1.5,"difficulty":2}]}]}"#;

    #[test]
    fn accepts_clean_and_fenced_json() {
        let fenced = format!("Sure! Here's your plan:\n```json\n{GOOD}\n```\nGood luck!");
        for text in [GOOD, fenced.as_str()] {
            let r = validate(text);
            assert!(r.errors.is_empty() && r.warnings.is_empty(), "{:?}", r.errors);
            let items = &r.courses[0].items;
            assert_eq!(items.len(), 2);
            assert_eq!(items[0].kind, "exam");
            assert_eq!(items[0].est_minutes, 600);
            assert_eq!(items[1].due, "2026-10-20T23:59");
            assert_eq!(items[1].est_minutes, 90);
            assert_eq!(items[1].notes, None);
            assert!(items[0].subtasks.is_empty() && items[0].after.is_empty() && items[0].branch.is_none());
        }
    }

    #[test]
    fn reports_bad_items_but_keeps_good_ones() {
        let text = GOOD
            .replace(r#""difficulty":4"#, r#""difficulty":7"#)
            .replace("2026-10-20", "2026-13-20");
        let r = validate(&text);
        assert_eq!(r.courses[0].items.len(), 0);
        assert_eq!(codes(&r.errors), vec!["bad_difficulty", "bad_due"]);
        // each says where: the course, the item's number and its title, and what it got
        let first = &r.errors[0].args;
        assert_eq!((first["course"].as_str(), first["n"].as_str(), first["title"].as_str(), first["got"].as_str()), ("MATH 221", "1", "Midterm 1", "7"));
        assert_eq!(r.errors[1].args["n"], "2");

        let r = validate(&GOOD.replace("Exam", "quiz"));
        assert_eq!((r.errors[0].code, r.errors[0].args["got"].as_str()), ("bad_kind", "quiz"));
    }

    #[test]
    fn rejects_garbage() {
        assert_eq!(codes(&validate("no json here").errors), vec!["no_json"]);
        assert_eq!(codes(&validate("{ not json }").errors), vec!["bad_json"]);
        let r = validate(r#"{"version":3,"courses":[]}"#);
        assert_eq!((r.errors[0].code, r.errors[0].args["version"].as_str()), ("bad_version", "3"));
        assert_eq!(codes(&validate(r#"{"version":1,"courses":[]}"#).errors), vec!["no_courses"]);
        for bad in ["2026-10-14T25:00", "2026-10-14T18", "2026-10-14T18:00:00:00", "Oct 14"] {
            assert_eq!(normalize_due(bad), None, "{bad}");
        }
        assert_eq!(normalize_due("2026-10-14 08:05:30").as_deref(), Some("2026-10-14T08:05"));
    }

    const V2: &str = r#"{"version":2,"courses":[
      {"code":"MATH 221","name":"Linear Algebra","items":[
        {"ref":"Midterm","kind":"exam","title":"Midterm 1","due":"2026-10-14T18:00","difficulty":4,"branch":"exams","after":["lab3"],
         "subtasks":[{"title":"Lecture 1","est_hours":1.5},{"title":"Practice set","est_hours":3,"due":"2026-10-12","difficulty":2}]},
        {"ref":"lab3","kind":"assignment","title":"Lab 3","due":"2026-10-07","est_hours":3,"difficulty":2}]},
      {"code":"PHYS 201","name":"Mechanics","items":[
        {"kind":"project","title":"Report","due":"2026-10-30","est_hours":6,"difficulty":3,"after":"midterm"}]}]}"#;

    #[test]
    fn version_2_has_subtasks_waits_and_branches() {
        let r = validate(V2);
        assert!(r.errors.is_empty() && r.warnings.is_empty(), "{:?} {:?}", r.errors, r.warnings);
        let mid = &r.courses[0].items[0];
        assert_eq!(mid.est_minutes, 270, "the parent's hours are the sum of its subtasks");
        assert_eq!((mid.name.as_deref(), mid.branch.as_deref()), (Some("midterm"), Some("exams")));
        assert_eq!(mid.after, vec!["lab3".to_string()]);
        assert_eq!(mid.subtasks[0].due, "2026-10-14T18:00", "a subtask without a date is due with its parent");
        assert_eq!((mid.subtasks[0].difficulty, mid.subtasks[1].difficulty), (4, 2));
        assert_eq!(r.courses[1].items[0].after, vec!["midterm".to_string()], "a single string works for after, across courses");
    }

    #[test]
    fn bad_subtasks_are_skipped_not_the_item() {
        let r = validate(&V2.replace(r#""est_hours":1.5"#, r#""est_hours":0"#));
        assert_eq!(r.courses[0].items[0].subtasks.len(), 1);
        assert_eq!(r.courses[0].items[0].est_minutes, 180);
        assert_eq!(codes(&r.errors), vec!["sub_bad_hours"]);
        assert_eq!((r.errors[0].args["sub"].as_str(), r.errors[0].args["sub_title"].as_str()), ("1", "Lecture 1"));
        // without subtasks an estimate is required
        let r = validate(&V2.replace(r#""est_hours":6,"#, ""));
        assert_eq!(codes(&r.errors), vec!["hours_required"]);
    }

    #[test]
    fn unknown_duplicate_and_looping_refs_are_dropped_with_a_warning() {
        let r = validate(&V2.replace(r#""after":["lab3"]"#, r#""after":["nope"]"#));
        assert!(r.courses[0].items[0].after.is_empty());
        assert_eq!((r.warnings[0].code, r.warnings[0].args["ref"].as_str()), ("after_missing", "nope"));

        let r = validate(&V2.replace(r#""ref":"lab3""#, r#""ref":"midterm""#));
        assert!(codes(&r.warnings).contains(&"ref_twice"), "{:?}", r.warnings);

        // Midterm waits for lab3 and lab3 waits for Midterm
        let r = validate(&V2.replace(r#""kind":"assignment","title":"Lab 3""#, r#""after":["midterm"],"kind":"assignment","title":"Lab 3""#));
        assert!(codes(&r.warnings).contains(&"loop"), "{:?}", r.warnings);
        // Report still waits for Midterm: it isn't part of the loop
        assert_eq!(r.courses[1].items[0].after, vec!["midterm".to_string()]);
    }

    // An exam split by lecture: lecture 3 builds heavily on lecture 2, and the problems come after
    // both. Items and subtasks share one set of names, so a subtask can also wait for another item.
    const LECTURES: &str = r#"{"version":2,"courses":[{"code":"MATH 221","name":"Linear Algebra","items":[
      {"ref":"lab","kind":"assignment","title":"Lab 3","due":"2026-10-07","est_hours":3,"difficulty":2},
      {"ref":"mid","kind":"exam","title":"Midterm","due":"2026-10-14","difficulty":4,"subtasks":[
        {"ref":"l2","title":"Lecture 2","est_hours":1.5,"after":["lab"]},
        {"ref":"l3","title":"Lecture 3","est_hours":1.5,"after":"l2"},
        {"title":"Problems, lectures 2 and 3","est_hours":3,"after":["l2","l3"]}]}]}]}"#;

    #[test]
    fn subtasks_can_wait_for_each_other_and_for_items() {
        let r = validate(LECTURES);
        assert!(r.errors.is_empty() && r.warnings.is_empty(), "{:?} {:?}", r.errors, r.warnings);
        let subs = &r.courses[0].items[1].subtasks;
        assert_eq!((subs[0].name.as_deref(), subs[0].after.clone()), (Some("l2"), vec!["lab".to_string()]));
        assert_eq!(subs[1].after, vec!["l2".to_string()], "a single string works for after");
        assert_eq!((subs[2].name.as_deref(), subs[2].after.clone()), (None, vec!["l2".to_string(), "l3".to_string()]));
    }

    #[test]
    fn bad_subtask_waits_are_dropped_with_a_warning() {
        // not in the list
        let r = validate(&LECTURES.replace(r#""after":"l2""#, r#""after":"nope""#));
        assert!(r.courses[0].items[1].subtasks[1].after.is_empty());
        let w = &r.warnings[0];
        assert_eq!((w.code, w.args["title"].as_str(), w.args["ref"].as_str()), ("after_missing", "Lecture 3", "nope"));

        // a subtask waiting for its own item, and an item waiting for its own subtask, are one piece of work
        let r = validate(&LECTURES.replace(r#""after":["l2","l3"]"#, r#""after":["mid"]"#));
        assert_eq!(codes(&r.warnings), vec!["after_same_item"]);
        let r = validate(&LECTURES.replace(r#""difficulty":4,"subtasks""#, r#""difficulty":4,"after":["l2"],"subtasks""#));
        assert_eq!(codes(&r.warnings), vec!["after_same_item"]);
        assert!(r.courses[0].items[1].after.is_empty());

        // a name used by an item and a subtask
        let r = validate(&LECTURES.replace(r#""ref":"l3""#, r#""ref":"mid""#));
        assert!(codes(&r.warnings).contains(&"ref_twice"), "{:?}", r.warnings);

        // lecture 2 after lecture 3 and lecture 3 after lecture 2: a loop, both waits dropped
        let r = validate(&LECTURES.replace(r#""ref":"l2","title":"Lecture 2","est_hours":1.5,"after":["lab"]"#, r#""ref":"l2","title":"Lecture 2","est_hours":1.5,"after":["l3"]"#));
        assert!(codes(&r.warnings).contains(&"loop"), "{:?}", r.warnings);
        let subs = &r.courses[0].items[1].subtasks;
        assert!(subs[0].after.is_empty() && subs[1].after.is_empty(), "the loop's waits are dropped");
        // the problems still wait for both lectures: they are not part of the loop
        assert_eq!(subs[2].after, vec!["l2".to_string(), "l3".to_string()]);
    }
}
