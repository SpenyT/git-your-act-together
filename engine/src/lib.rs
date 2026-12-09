//! Study-planner engine: scheduler + import validator, compiled to WASM.
//! JSON strings in, JSON strings out — the boundary stays dumb and debuggable.

pub mod commit;
pub mod import;
pub mod kdf;
pub mod schedule;
pub mod sha1;
pub mod workspace;

use wasm_bindgen::prelude::*;

/// The user's projects, items and waits: built once whenever they change, then asked for the plan,
/// the totals, and whether a change keeps the rules. See workspace.rs.
#[wasm_bindgen]
pub struct Workspace(workspace::Workspace);

#[wasm_bindgen]
impl Workspace {
    #[wasm_bindgen(constructor)]
    pub fn new(snapshot: &str) -> Result<Workspace, JsError> {
        Ok(Workspace(workspace::Workspace::new(serde_json::from_str(snapshot)?)))
    }

    /// `input`: the planner's input without items (days, hours, pins, skips, the previous plan).
    pub fn plan(&self, input: &str) -> Result<String, JsError> {
        let plan = self.0.plan(serde_json::from_str(input)?).map_err(|e| JsError::new(&e))?;
        Ok(serde_json::to_string(&plan)?)
    }

    pub fn rollup(&self) -> String {
        serde_json::to_string(&self.0.rollup()).expect("result always serializes")
    }

    /// Why `child` (none: a new item) can't go under `parent`, as a rule code; none if it can.
    pub fn can_nest(&self, child: Option<String>, parent: &str) -> Option<String> {
        self.0.tree().can_nest(child.as_deref(), parent).err().map(|r| r.code().into())
    }

    /// Why project `child` (none: a new one) can't go inside project `parent`; none if it can.
    pub fn can_nest_project(&self, child: Option<String>, parent: &str) -> Option<String> {
        self.0.project_tree().can_nest(child.as_deref(), parent).err().map(|r| r.code().into())
    }

    /// The project and every project inside it.
    pub fn project_subtree(&self, id: &str) -> Vec<String> {
        let t = self.0.project_tree();
        t.idx(id).map(|i| t.subtree(i).into_iter().map(|x| t.id(x).to_string()).collect()).unwrap_or_default()
    }

    /// Why `waiter` can't wait on `on` (each an item or a project), as a rule code; none if it can.
    pub fn can_wait(&self, waiter: &str, on: &str) -> Option<String> {
        self.0.graph().can_wait(waiter, on).err().map(|r| r.code().into())
    }

    /// Every item and project `waiter` can't wait on (for pickers).
    pub fn not_waitable(&self, waiter: &str) -> Vec<String> {
        self.0.graph().not_waitable(waiter).into_iter().map(String::from).collect()
    }

    /// The unfinished items and projects holding `id` back, its own waits and inherited ones.
    pub fn blockers(&self, id: &str) -> Vec<String> {
        self.0.blockers(id).into_iter().map(String::from).collect()
    }

    /// `blockers` of every item and project that has any, in one call: JSON `[[id, [blocker…]], …]`.
    pub fn all_blockers(&self) -> String {
        serde_json::to_string(&self.0.all_blockers()).expect("result always serializes")
    }

    /// The item and everything inside it.
    pub fn subtree(&self, id: &str) -> Vec<String> {
        let t = self.0.tree();
        t.idx(id).map(|i| t.subtree(i).into_iter().map(|x| t.id(x).to_string()).collect()).unwrap_or_default()
    }
}

#[wasm_bindgen]
pub fn validate_import(text: &str, known: &str) -> String {
    // `known` is a JSON list of the student's own items the reply may point at; unreadable means none
    let known: Vec<import::Known> = serde_json::from_str(known).unwrap_or_default();
    serde_json::to_string(&import::validate_with(text, &known)).expect("result always serializes")
}

/// The commit line's brain: built once from the student's data (when it changes), then asked
/// to read each keystroke. See commit.rs for the grammar.
#[wasm_bindgen]
pub struct CommitContext(commit::Context);

#[wasm_bindgen]
impl CommitContext {
    #[wasm_bindgen(constructor)]
    pub fn new(context: &str) -> Result<CommitContext, JsError> {
        Ok(CommitContext(serde_json::from_str(context)?))
    }

    /// The line parsed into JSON: what it does, what's wrong with it, what it'll default to.
    pub fn parse(&self, text: &str) -> String {
        serde_json::to_string(&self.0.parse(text)).expect("result always serializes")
    }

    /// What could be typed at `cursor` (a UTF-16 offset): the span to replace and the rows to offer.
    pub fn complete(&self, text: &str, cursor: usize) -> String {
        serde_json::to_string(&self.0.complete(text, cursor)).expect("result always serializes")
    }
}

/// 40-hex SHA-1 of a string, for commit hashes.
#[wasm_bindgen]
pub fn sha1(text: &str) -> String {
    sha1::sha1_hex(text.as_bytes())
}

/// A 32-byte key from a passphrase (Argon2id). See kdf.rs.
#[wasm_bindgen]
pub fn derive_key(passphrase: &str, salt: &[u8], m_kib: u32, t: u32, p: u32) -> Result<Vec<u8>, JsError> {
    kdf::derive(passphrase.as_bytes(), salt, m_kib, t, p)
        .map(|k| k.to_vec())
        .map_err(|e| JsError::new(&e))
}

pub(crate) fn parse_date(s: &str) -> Option<i64> {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return None;
    }
    let y: i64 = s[0..4].parse().ok()?;
    let m: u32 = s[5..7].parse().ok()?;
    let d: u32 = s[8..10].parse().ok()?;
    let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
    let max = match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return None,
    };
    (1..=max).contains(&d).then(|| days_from_civil(y, m, d))
}

/// days since epoch → "YYYY-MM-DD"
pub(crate) fn fmt_date(z: i64) -> String {
    let (y, m, d) = civil_from_days(z);
    format!("{y:04}-{m:02}-{d:02}")
}

/// 0 = Sunday (matches JS getDay() and Postgres extract(dow)).
pub(crate) fn weekday(z: i64) -> usize {
    (z + 4).rem_euclid(7) as usize
}

// Howard Hinnant's civil date algorithms (proleptic Gregorian).
fn days_from_civil(y: i64, m: u32, d: u32) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m as i64 + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d as i64 - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

pub(crate) fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719468;
    let era = z.div_euclid(146097);
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = (if mp < 10 { mp + 3 } else { mp - 9 }) as u32;
    (if m <= 2 { yoe + era * 400 + 1 } else { yoe + era * 400 }, m, d)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates_roundtrip() {
        assert_eq!(parse_date("1970-01-01"), Some(0));
        assert_eq!(weekday(0), 4); // Thursday
        assert_eq!(weekday(parse_date("2026-11-28").unwrap()), 6); // Saturday
        for z in -1000..30000 {
            assert_eq!(parse_date(&fmt_date(z)), Some(z));
        }
        assert_eq!(parse_date("2024-02-29").map(fmt_date).as_deref(), Some("2024-02-29"));
        assert_eq!(parse_date("2026-02-29"), None);
        assert_eq!(parse_date("2026-13-01"), None);
        assert_eq!(parse_date("2026-1-01"), None);
    }
}
