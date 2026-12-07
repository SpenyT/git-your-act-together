//! The commit line: parses what the student types into an item (or a git-style command) and
//! says what's wrong with it while they type. Two dialects share one parser:
//!
//!   easy:  "Lecture 7" 1h30 fri 19 @MATH221/labs exam in "Midterm 2" after "Lecture 6" !4
//!   git:   git commit -m "Lecture 7" -e 1h30 -d fri 19 -c MATH221/labs -k exam -p "Midterm 2" -a "Lecture 6" -D 4
//!          git checkout math221/labs | git merge "Lab 5" "Project"
//!
//! A project is named by its code, or by its path when it sits inside another (`MATH221/labs`);
//! a path whose last part is new makes that sub-project.
//!
//! Quotes keep a phrase together. Diagnostics carry codes and spans (UTF-16 offsets, so the
//! page can underline them); the page turns codes into translated sentences.

use crate::workspace::{Rule, Tree, MAX_DEPTH};
use crate::{civil_from_days, fmt_date, parse_date, weekday};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

// ---- What the page tells us about the student's data -------------------------------------------

#[derive(Deserialize, Default)]
pub struct Head {
    pub project: Option<String>,
}

#[derive(Deserialize)]
pub struct ProjectIn {
    pub id: String,
    pub code: String,
    /// The project it sits in (projects nest, at most `MAX_DEPTH` levels).
    #[serde(default)]
    pub parent_id: Option<String>,
}

#[derive(Deserialize)]
pub struct ItemIn {
    pub id: String,
    pub title: String,
    pub project_id: String,
    #[serde(default)]
    pub parent_id: Option<String>,
    /// Local "YYYY-MM-DD".
    pub due: String,
    pub kind: String,
    /// Hash of the commit that created it ("" if unknown).
    #[serde(default)]
    pub hash: String,
    /// Finished items can't be picked as a parent or something to wait for.
    #[serde(default)]
    pub done: bool,
}

/// A due date further out than this (three years) is taken to be a typo. The page's date field
/// uses the same limit (`MAX_DUE_DAYS` in web/src/lib/date.ts): keep the two in step.
const FAR_DAYS: i64 = 1096;

/// Words the page's language uses, lowercased and without accents, so Rust stays locale-free.
#[derive(Deserialize, Default)]
pub struct Names {
    /// Index 0 = Sunday; each entry lists the accepted full names (app language, English).
    #[serde(default)]
    pub weekdays: Vec<Vec<String>>,
    /// Index 0 = January.
    #[serde(default)]
    pub months: Vec<Vec<String>>,
    /// "today" → 0, "tomorrow" → 1, "demain" → 1 …
    #[serde(default)]
    pub relative: HashMap<String, i64>,
    /// "exam" → ["exam", "examen"] …
    #[serde(default)]
    pub kinds: HashMap<String, Vec<String>>,
}

#[derive(Deserialize)]
pub struct Context {
    pub today: String,
    #[serde(default)]
    pub head: Head,
    #[serde(default)]
    pub projects: Vec<ProjectIn>,
    #[serde(default)]
    pub items: Vec<ItemIn>,
    /// (waits, on): each an item or a project id.
    #[serde(default)]
    pub deps: Vec<(String, String)>,
    #[serde(default)]
    pub names: Names,
}

// ---- What we tell the page ---------------------------------------------------------------------

#[derive(Serialize, Debug, PartialEq, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum Level {
    Error,
    Warning,
    Hint,
}

#[derive(Serialize, Debug, PartialEq, Clone)]
pub struct Diag {
    pub level: Level,
    pub code: &'static str,
    /// UTF-16 offsets into the typed line.
    pub start: usize,
    pub end: usize,
    pub args: HashMap<&'static str, String>,
}

#[derive(Serialize, Debug, Default, PartialEq)]
pub struct Parsed {
    /// "empty" | "commit" | "checkout" | "merge"
    pub action: &'static str,
    pub title: String,
    /// Effective values: what was typed, else the default that will be used.
    pub minutes: u32,
    pub due: String,
    pub project_id: Option<String>,
    /// A project that doesn't exist yet and will be created (its code), when the line names one.
    pub new_project: Option<String>,
    /// The project the new one goes inside (`@MATH221/labs` with labs new); None: a top-level project.
    pub new_project_in: Option<String>,
    pub kind: String,
    pub difficulty: u8,
    pub parent_id: Option<String>,
    /// Items and projects it waits on (commit), or the source of a merge.
    pub after: Vec<String>,
    /// merge: the item or project that will wait.
    pub item_id: Option<String>,
    /// Which of minutes / due / project / kind / difficulty / parent were typed.
    pub explicit: Vec<&'static str>,
    /// Where each part of a commit was typed (UTF-16 offsets): title, project, minutes, due, kind,
    /// difficulty, parent, after. The page uses it to put the cursor on a value.
    pub spans: HashMap<&'static str, (usize, usize)>,
    pub diagnostics: Vec<Diag>,
}

impl Parsed {
    pub fn has_error(&self) -> bool {
        self.diagnostics.iter().any(|d| d.level == Level::Error)
    }
}

// ---- Text helpers ------------------------------------------------------------------------------

/// Lowercase and drop accents (French and friends), so "Février" matches "fevrier".
pub fn norm(s: &str) -> String {
    s.chars()
        .flat_map(|c| c.to_lowercase())
        .map(|c| match c {
            'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' => 'a',
            'ç' => 'c',
            'è' | 'é' | 'ê' | 'ë' => 'e',
            'ì' | 'í' | 'î' | 'ï' => 'i',
            'ñ' => 'n',
            'ò' | 'ó' | 'ô' | 'õ' | 'ö' => 'o',
            'ù' | 'ú' | 'û' | 'ü' => 'u',
            'ý' | 'ÿ' => 'y',
            '’' => '\'',
            c => c,
        })
        .collect()
}

fn edit_distance(a: &str, b: &str) -> usize {
    let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for i in 1..=a.len() {
        let mut prev = row[0];
        row[0] = i;
        for j in 1..=b.len() {
            let cur = row[j];
            row[j] = (prev + usize::from(a[i - 1] != b[j - 1])).min(row[j] + 1).min(row[j - 1] + 1);
            prev = cur;
        }
    }
    row[b.len()]
}

/// The closest candidate within a couple of typos, for "did you mean".
fn closest<'a>(word: &str, candidates: impl IntoIterator<Item = &'a str>) -> Option<String> {
    let w = norm(word);
    let limit = if w.chars().count() <= 4 { 1 } else { 2 };
    candidates
        .into_iter()
        .map(|c| (edit_distance(&w, &norm(c)), c))
        .filter(|(d, _)| *d <= limit)
        .min_by_key(|(d, c)| (*d, c.len()))
        .map(|(_, c)| c.to_string())
}

struct Tok {
    text: String,
    quoted: bool,
    start: usize,
    end: usize,
}

fn is_quote(c: char) -> bool {
    matches!(c, '"' | '“' | '”')
}

/// Splits on spaces; "quoted" or “quoted” text is one token. Also returns the span of an
/// unterminated quote.
fn tokenize(s: &str) -> (Vec<Tok>, Option<(usize, usize)>) {
    let chars: Vec<char> = s.chars().collect();
    let mut toks = vec![];
    let mut unterminated = None;
    let (mut i, mut pos) = (0, 0); // char index, UTF-16 offset
    while i < chars.len() {
        let c = chars[i];
        if c.is_whitespace() {
            pos += c.len_utf16();
            i += 1;
        } else if is_quote(c) {
            let start = pos;
            pos += c.len_utf16();
            i += 1;
            let mut text = String::new();
            let mut closed = false;
            while i < chars.len() {
                let d = chars[i];
                pos += d.len_utf16();
                i += 1;
                if is_quote(d) {
                    closed = true;
                    break;
                }
                text.push(d);
            }
            if !closed {
                unterminated = Some((start, pos));
            }
            if !text.trim().is_empty() {
                toks.push(Tok { text: text.trim().to_string(), quoted: true, start, end: pos });
            }
        } else {
            let start = pos;
            let mut text = String::new();
            // a lone @ ends where a quote starts, so @"MATH 221" is the @ and then the quoted code
            while i < chars.len() && !chars[i].is_whitespace() && !(text == "@" && is_quote(chars[i])) {
                pos += chars[i].len_utf16();
                text.push(chars[i]);
                i += 1;
            }
            toks.push(Tok { text, quoted: false, start, end: pos });
        }
    }
    (toks, unterminated)
}

fn is_flag(t: &Tok) -> bool {
    !t.quoted && t.text.starts_with('-') && t.text.chars().nth(1).is_some_and(|c| c.is_alphabetic() || c == '-')
}

const FLAGS: [(&str, char); 18] = [
    ("-m", 'm'),
    ("--message", 'm'),
    ("-c", 'c'),
    ("--project", 'c'),
    ("-d", 'd'),
    ("--due", 'd'),
    ("-e", 'e'),
    ("--estimate", 'e'),
    ("--time", 'e'),
    ("-k", 'k'),
    ("--kind", 'k'),
    ("-D", 'D'),
    ("--difficulty", 'D'),
    ("--diff", 'D'),
    ("-p", 'p'),
    ("--parent", 'p'),
    ("-a", 'a'),
    ("--after", 'a'),
];
const COMMANDS: [&str; 3] = ["commit", "checkout", "merge"];

fn flag(text: &str) -> Option<char> {
    FLAGS.iter().find(|(f, _)| *f == text).map(|(_, c)| *c)
}

/// The part of a commit a flag fills in (the key of `Parsed::spans`).
fn part_of(flag: char) -> &'static str {
    match flag {
        'm' => "title",
        'c' => "project",
        'e' => "minutes",
        'k' => "kind",
        'D' => "difficulty",
        'p' => "parent",
        _ => "after",
    }
}

/// A project code on its own: 2 to 6 letters, then 2 to 4 digits and maybe a letter (MATH221, SOEN384, CS101A).
fn code_like(w: &str) -> bool {
    let Some(at) = w.find(|c: char| c.is_ascii_digit()) else { return false };
    let (letters, rest) = w.split_at(at);
    let digits = rest.trim_end_matches(|c: char| c.is_alphabetic());
    let tail = &rest[digits.len()..];
    (2..=6).contains(&letters.chars().count())
        && letters.chars().all(|c| c.is_ascii_alphabetic())
        && (2..=4).contains(&digits.len())
        && digits.chars().all(|c| c.is_ascii_digit())
        && tail.chars().count() <= 1
}

/// "2h", "1.5h", "2h30", "90m", "45min" → minutes. A bare number counts as hours.
fn duration(w: &str) -> Option<u32> {
    let w = w.to_lowercase().replace(',', ".");
    let minutes = |x: f64| (x * 60.0).round() as u32;
    if let Some((h, rest)) = w.split_once('h') {
        let h: f64 = h.parse().ok()?;
        let extra = match rest.trim_end_matches(['m', 'n', 'i']) {
            "" => 0,
            r => r.parse::<u32>().ok().filter(|m| *m < 60)?,
        };
        return Some(minutes(h) + extra);
    }
    if let Some(m) = w.strip_suffix("min").or_else(|| w.strip_suffix('m')) {
        return m.parse().ok();
    }
    w.parse::<f64>().ok().filter(|_| !w.is_empty() && w.chars().all(|c| c.is_ascii_digit() || c == '.')).map(minutes)
}

/// A bare duration in the easy dialect needs its unit, so "Midterm 2" isn't two minutes.
fn unit_duration(w: &str) -> Option<u32> {
    let l = w.to_lowercase();
    (l.contains('h') || l.ends_with('m') || l.ends_with("min")).then(|| duration(w)).flatten()
}

/// With no projects yet, a word that looks like a project code makes one: MATH221, or "MATH 221"
/// written with a space (project numbers have three or four digits; "Lab 12" is a title).
fn read_new_project(projects: &[ProjectIn], f: &mut Fields, toks: &[Tok], i: usize) -> Option<usize> {
    if !projects.is_empty() || f.new_project.is_some() {
        return None;
    }
    let t = &toks[i];
    if code_like(&t.text) {
        f.new_project = Some((t.text.clone(), t.start, t.end));
        f.mark("project", t.start, t.end);
        return Some(i + 1);
    }
    let n = toks.get(i + 1).filter(|n| !n.quoted && n.text.chars().take_while(char::is_ascii_digit).count() >= 3 && code_like(&format!("{}{}", t.text, n.text)) && !code_like(&t.text))?;
    f.new_project = Some((format!("{} {}", t.text, n.text), t.start, n.end));
    f.mark("project", t.start, n.end);
    Some(i + 2)
}

// ---- The parser --------------------------------------------------------------------------------

#[derive(Default, Clone, Copy)]
struct DateParts {
    weekday: Option<usize>,
    month: Option<usize>,
    day: Option<u32>,
}

impl Context {
    fn name_of(&self, w: &str) -> Option<(Option<usize>, Option<usize>)> {
        let w = norm(w);
        if w.chars().count() < 3 || !w.chars().all(char::is_alphabetic) {
            return None;
        }
        let hit = |lists: &[Vec<String>]| lists.iter().position(|names| names.iter().any(|n| norm(n).starts_with(&w)));
        hit(&self.names.weekdays).map(|d| (Some(d), None)).or_else(|| hit(&self.names.months).map(|m| (None, Some(m))))
    }

    fn day_number(w: &str) -> Option<u32> {
        let t = w.trim_end_matches(|c: char| c.is_alphabetic());
        let suffix = &w[t.len()..];
        let ok = suffix.is_empty() || matches!(suffix.to_lowercase().as_str(), "st" | "nd" | "rd" | "th" | "er" | "e");
        t.parse().ok().filter(|d| ok && (1..=31).contains(d))
    }

    /// A date expression starting at tokens[i]; returns what it says and how many tokens it used.
    fn date_at(&self, toks: &[Tok], i: usize) -> Option<(DateParts, Option<i64>, usize)> {
        let t = toks.get(i).filter(|t| !t.quoted && !is_flag(t))?;
        let w = norm(&t.text);
        if let Some(&rel) = self.names.relative.get(&w) {
            return Some((DateParts::default(), Some(rel), 1));
        }
        if let Some(z) = parse_date(&t.text) {
            // an exact date carries its year, so it's an offset from today, not a pattern
            return Some((DateParts::default(), Some(z - parse_date(&self.today).unwrap_or(z)), 1));
        }
        let next = toks.get(i + 1).filter(|n| !n.quoted && !is_flag(n));
        if let Some((wd, mo)) = self.name_of(&t.text) {
            let day = next.and_then(|n| Self::day_number(&n.text));
            return Some((DateParts { weekday: wd, month: mo, day }, None, 1 + usize::from(day.is_some())));
        }
        if let (Some(day), Some((None, Some(mo)))) = (Self::day_number(&t.text), next.and_then(|n| self.name_of(&n.text))) {
            return Some((DateParts { weekday: None, month: Some(mo), day: Some(day) }, None, 2));
        }
        None
    }

    /// The next date on or after today that fits every part ("fri" alone means the next Friday).
    fn resolve(&self, p: DateParts) -> Option<String> {
        let today = parse_date(&self.today)?;
        let start = i64::from(p.day.is_none() && p.month.is_none());
        (start..400).map(|i| today + i).find(|&z| {
            let (_, m, d) = civil_from_days(z);
            p.weekday.is_none_or(|w| w == weekday(z)) && p.day.is_none_or(|x| x == d) && p.month.is_none_or(|x| x + 1 == m as usize)
        }).map(fmt_date)
    }

    /// A project by code, or by path (`MATH221/labs`). A bare code finds a top-level project first,
    /// then the one sub-project that has it (two sub-projects sharing a code need their path).
    fn project(&self, text: &str) -> Option<&ProjectIn> {
        let key = |s: &str| norm(s).replace(char::is_whitespace, "");
        if let Some((up, name)) = text.rsplit_once('/') {
            let up = self.project(up)?;
            return self.projects.iter().find(|c| c.parent_id.as_deref() == Some(up.id.as_str()) && key(&c.code) == key(name));
        }
        let mut any = self.projects.iter().filter(|c| key(&c.code) == key(text));
        self.projects.iter().find(|c| c.parent_id.is_none() && key(&c.code) == key(text)).or_else(|| match (any.next(), any.next()) {
            (Some(one), None) => Some(one),
            _ => None,
        })
    }

    /// A project's path: its code, after its parents' (`MATH221/labs`).
    fn path(&self, c: &ProjectIn) -> String {
        let mut parts = vec![c.code.replace(char::is_whitespace, "")];
        let mut up = c.parent_id.as_deref();
        while let Some(p) = up.and_then(|id| self.projects.iter().find(|x| x.id == id)) {
            if parts.len() > MAX_DEPTH {
                break; // a loop in bad data
            }
            parts.push(p.code.replace(char::is_whitespace, ""));
            up = p.parent_id.as_deref();
        }
        parts.reverse();
        parts.join("/")
    }

    /// How deep a project sits: 1 at the top.
    fn depth(&self, c: &ProjectIn) -> usize {
        self.path(c).matches('/').count() + 1
    }

    /// An item by quoted title or commit hash prefix: HEAD's project first, then everything.
    fn find_ref(&self, text: &str) -> Result<&ItemIn, (&'static str, String)> {
        let t = norm(text);
        let hex = t.len() >= 4 && t.len() <= 40 && t.chars().all(|c| c.is_ascii_hexdigit());
        if hex {
            let by_hash: Vec<&ItemIn> = self.items.iter().filter(|i| !i.hash.is_empty() && i.hash.starts_with(&t)).collect();
            match by_hash.as_slice() {
                [one] => return Ok(one),
                [] => {}
                many => return Err(("ambiguous_ref", self.candidates(many))),
            }
        }
        let head = self.head.project.as_deref();
        let pools: [Vec<&ItemIn>; 2] = [
            self.items.iter().filter(|i| Some(i.project_id.as_str()) == head).collect(),
            self.items.iter().collect(),
        ];
        for pool in &pools {
            let exact: Vec<&ItemIn> = pool.iter().copied().filter(|i| norm(&i.title) == t).collect();
            match exact.as_slice() {
                [one] => return Ok(one),
                [] => {}
                many => return Err(("ambiguous_ref", self.candidates(many))),
            }
        }
        let starts: Vec<&ItemIn> = self.items.iter().filter(|i| norm(&i.title).starts_with(&t)).collect();
        match starts.as_slice() {
            [one] if t.chars().count() >= 3 => Ok(one),
            [_, ..] if t.chars().count() >= 3 => Err(("ambiguous_ref", self.candidates(&starts))),
            _ => Err(("unknown_ref", closest(text, self.items.iter().map(|i| i.title.as_str())).unwrap_or_default())),
        }
    }

    fn candidates(&self, items: &[&ItemIn]) -> String {
        let name = |i: &ItemIn| {
            let code = self.projects.iter().find(|c| c.id == i.project_id).map_or("", |c| c.code.as_str());
            format!("{} ({} {})", i.title, code, i.hash.get(..7).unwrap_or(""))
        };
        items.iter().take(4).map(|i| name(i)).collect::<Vec<_>>().join(", ")
    }

    /// The items as a tree: what decides nesting (see workspace.rs).
    fn tree(&self) -> Tree {
        Tree::new(self.items.iter().map(|i| (i.id.as_str(), i.parent_id.as_deref())), std::iter::empty())
    }

    /// Items in their projects, projects in theirs, and the waits: what decides waiting (see workspace.rs).
    fn graph(&self) -> Tree {
        Tree::build(
            self.items
                .iter()
                .map(|i| (i.id.as_str(), i.parent_id.as_deref().or(Some(i.project_id.as_str())), false))
                .chain(self.projects.iter().map(|c| (c.id.as_str(), c.parent_id.as_deref(), true))),
            self.deps.iter().map(|(a, b)| (a.as_str(), b.as_str())),
        )
    }

    /// `@CODE` or `@MATH221/labs` as something to wait on; an unknown one is reported.
    fn project_ref<'a>(&'a self, f: &mut Fields<'a>, t: &Tok) -> Option<&'a ProjectIn> {
        let code = t.text.trim_start_matches('@');
        let found = self.project(code);
        if found.is_none() {
            let paths: Vec<String> = self.projects.iter().map(|c| self.path(c)).collect();
            let sug = closest(code, paths.iter().map(String::as_str)).unwrap_or_default();
            f.add(Level::Error, "unknown_project", t.start, t.end, &[("text", code.to_string()), ("suggestion", sug)]);
        }
        found
    }

    /// One end of a merge: `@project` or an item. (id, name)
    fn node_ref<'a>(&'a self, f: &mut Fields<'a>, t: &Tok) -> Option<(String, String)> {
        if t.text.starts_with('@') && !t.quoted {
            return self.project_ref(f, t).map(|c| (c.id.clone(), self.path(c)));
        }
        self.item_ref(f, t).map(|i| (i.id.clone(), i.title.clone()))
    }

    fn head_project(&self) -> Option<&ProjectIn> {
        let head = self.head.project.as_deref()?;
        self.projects.iter().find(|c| c.id == head)
    }

    /// `git <command>`, `/<command>` or a bare line (a commit): the action, and where the rest of
    /// the line starts. A word that isn't a command is the error to report.
    fn command_of(toks: &[Tok]) -> Result<(&'static str, usize), Diag> {
        let wrong = |t: &Tok, w: &str| Diag {
            level: Level::Error,
            code: "unknown_command",
            start: t.start,
            end: t.end,
            args: HashMap::from([("word", t.text.clone()), ("suggestion", closest(w, COMMANDS).unwrap_or_default())]),
        };
        let first = &toks[0];
        if !first.quoted && first.text.eq_ignore_ascii_case("git") {
            let Some(t) = toks.get(1).filter(|t| !t.quoted && !is_flag(t)) else { return Ok(("commit", 1)) };
            let w = t.text.to_lowercase();
            return COMMANDS.iter().find(|c| **c == w).map(|c| (*c, 2)).ok_or_else(|| wrong(t, &w));
        }
        // `/checkout …` is `git checkout …`: the same four commands, one keystroke less
        if !first.quoted && first.text.len() > 1 && first.text.starts_with('/') {
            let w = first.text[1..].to_lowercase();
            return COMMANDS.iter().find(|c| **c == w).map(|c| (*c, 1)).ok_or_else(|| wrong(first, &w));
        }
        Ok(("commit", 0))
    }

    /// An item for a ref token, saying why not when there isn't one.
    fn item_ref<'a>(&'a self, f: &mut Fields<'a>, t: &Tok) -> Option<&'a ItemIn> {
        match self.find_ref(&t.text) {
            Ok(it) => Some(it),
            Err((code, extra)) => {
                let key = if code == "ambiguous_ref" { "candidates" } else { "suggestion" };
                f.add(Level::Error, code, t.start, t.end, &[("text", t.text.clone()), (key, extra)]);
                None
            }
        }
    }

    /// The flag at toks[i] and the value it takes; returns where reading goes on.
    fn read_flag<'a>(&'a self, f: &mut Fields<'a>, toks: &[Tok], i: usize) -> usize {
        let t = &toks[i];
        let Some(fl) = flag(&t.text) else {
            let sug = if t.text.starts_with("--") { closest(&t.text, FLAGS.iter().map(|(name, _)| *name)) } else { None };
            f.add(Level::Error, "unknown_flag", t.start, t.end, &[("flag", t.text.clone()), ("suggestion", sug.unwrap_or_default())]);
            return i + 1;
        };
        if fl == 'd' {
            return self.read_due_flag(f, toks, i);
        }
        let Some(v) = toks.get(i + 1).filter(|v| !is_flag(v)) else {
            f.add(Level::Error, "missing_value", t.start, t.end, &[("flag", t.text.clone())]);
            return i + 1;
        };
        self.apply_flag(f, fl, v);
        f.mark(part_of(fl), t.start, v.end);
        i + 2
    }

    fn read_due_flag<'a>(&'a self, f: &mut Fields<'a>, toks: &[Tok], i: usize) -> usize {
        let t = &toks[i];
        let Some((p, rel, n)) = self.date_at(toks, i + 1) else {
            match toks.get(i + 1).filter(|n| !is_flag(n)) {
                Some(n) => f.add(Level::Error, "bad_date", n.start, n.end, &[("text", n.text.clone())]),
                None => f.add(Level::Error, "missing_value", t.start, t.end, &[("flag", t.text.clone())]),
            }
            return i + 1;
        };
        f.set_due(p, rel, toks[i + 1].start, toks[i + n].end);
        f.mark("due", t.start, toks[i + n].end);
        i + 1 + n
    }

    fn apply_flag<'a>(&'a self, f: &mut Fields<'a>, fl: char, v: &Tok) {
        match fl {
            'm' => f.titles.push(v.text.clone()),
            'c' => self.flag_project(f, v),
            'e' => match duration(&v.text) {
                Some(m) if m > 0 => f.minutes += m,
                _ => f.add(Level::Error, "bad_duration", v.start, v.end, &[("text", v.text.clone())]),
            },
            'k' => match self.kind_of(&v.text) {
                Some(k) => f.kind = Some(k),
                None => {
                    let all: Vec<&str> = self.names.kinds.keys().map(String::as_str).collect();
                    let sug = closest(&v.text, all).unwrap_or_default();
                    f.add(Level::Error, "bad_kind", v.start, v.end, &[("text", v.text.clone()), ("suggestion", sug)]);
                }
            },
            'D' => f.set_difficulty(&v.text, v),
            'p' => f.parent = self.item_ref(f, v).or(f.parent),
            _ if v.text.starts_with('@') && !v.quoted => {
                if let Some(c) = self.project_ref(f, v) {
                    f.after_projects.push(c);
                }
            }
            _ => {
                if let Some(it) = self.item_ref(f, v) {
                    f.after.push(it);
                }
            }
        }
    }

    fn flag_project<'a>(&'a self, f: &mut Fields<'a>, v: &Tok) {
        match self.project(&v.text) {
            Some(c) => f.project = Some(c),
            // a path ending in a new name is a new sub-project
            None if v.text.contains('/') => f.new_project = Some((v.text.clone(), v.start, v.end)),
            // a near miss of a project you have is a typo; anything else is a new project
            None => match closest(&v.text, self.projects.iter().map(|c| c.code.as_str())) {
                Some(sug) => f.add(Level::Error, "unknown_project", v.start, v.end, &[("text", v.text.clone()), ("suggestion", sug)]),
                None => f.new_project = Some((v.text.clone(), v.start, v.end)),
            },
        }
    }

    /// A word of a commit line that isn't a flag (the easy dialect, or a title); returns where
    /// reading goes on.
    fn read_word<'a>(&'a self, f: &mut Fields<'a>, toks: &[Tok], i: usize) -> usize {
        let t = &toks[i];
        if t.quoted {
            f.title(t);
            return i + 1;
        }
        if let Some(next) = self.read_marked(f, toks, i) {
            return next;
        }
        let next = toks.get(i + 1);
        // project codes may contain a space: "MATH 221"
        let joined = next.filter(|n| !n.quoted).and_then(|n| self.project(&format!("{}{}", t.text, n.text)));
        if let Some(c) = joined {
            f.project = Some(c);
            f.mark("project", t.start, toks[i + 1].end);
            return i + 2;
        }
        if let Some(c) = self.project(&t.text) {
            f.project = Some(c);
            f.mark("project", t.start, t.end);
            return i + 1;
        }
        if let Some(m) = unit_duration(&t.text) {
            f.minutes += m;
            f.mark("minutes", t.start, t.end);
            return i + 1;
        }
        if let Some((p, rel, n)) = self.date_at(toks, i) {
            let end = toks[i + n - 1].end;
            f.set_due(p, rel, t.start, end);
            f.mark("due", t.start, end);
            return i + n;
        }
        if let Some(k) = self.kind_of(&t.text).filter(|k| k != "other") {
            f.kind = Some(k);
            f.mark("kind", t.start, t.end);
            return i + 1;
        }
        if let Some(next) = read_new_project(&self.projects, f, toks, i) {
            return next;
        }
        f.title(t);
        i + 1
    }

    /// A word with a marker: `in "x"`, `after "x"`, `!4`, `@CODE` / `@"MATH 221"` / `@MATH221/labs`.
    fn read_marked<'a>(&'a self, f: &mut Fields<'a>, toks: &[Tok], i: usize) -> Option<usize> {
        let t = &toks[i];
        let w = norm(&t.text);
        let next = toks.get(i + 1);
        let refish = |n: &Tok| n.quoted || (n.text.len() >= 4 && n.text.chars().all(|c| c.is_ascii_hexdigit()) && self.items.iter().any(|it| !it.hash.is_empty() && it.hash.starts_with(&n.text.to_lowercase())));
        if let Some(n) = next.filter(|n| w == "after" && n.text.len() > 1 && n.text.starts_with('@') && !n.quoted) {
            if let Some(c) = self.project_ref(f, n) {
                f.after_projects.push(c);
            }
            f.mark("after", t.start, n.end);
            return Some(i + 2);
        }
        if let Some(n) = next.filter(|n| matches!(w.as_str(), "in" | "after") && refish(n)) {
            if let Some(it) = self.item_ref(f, n) {
                if w == "in" {
                    f.parent = Some(it);
                } else {
                    f.after.push(it);
                }
            }
            f.mark(if w == "in" { "parent" } else { "after" }, t.start, n.end);
            return Some(i + 2);
        }
        if let Some(d) = t.text.strip_prefix('!') {
            f.mark("difficulty", t.start, t.end);
            f.set_difficulty(d, t);
            return Some(i + 1);
        }
        t.text.starts_with('@').then(|| self.read_at(f, toks, i))
    }

    /// `@CODE`, or `@"MATH 221"`: that project, made if you don't have it yet.
    fn read_at<'a>(&'a self, f: &mut Fields<'a>, toks: &[Tok], i: usize) -> usize {
        let t = &toks[i];
        let next = toks.get(i + 1);
        let (code, used) = match (t.text.len() > 1, next) {
            (true, _) => (t.text[1..].to_string(), 1),
            (false, Some(n)) if n.quoted => (n.text.clone(), 2),
            _ => (String::new(), 1),
        };
        let end = toks[i + used - 1].end;
        if code.is_empty() {
            f.title(t);
        } else {
            match self.project(&code) {
                Some(c) => f.project = Some(c),
                None => f.new_project = Some((code, t.start, end)),
            }
            f.mark("project", t.start, end);
        }
        i + used
    }

    pub fn parse(&self, text: &str) -> Parsed {
        let mut out = Parsed { action: "empty", ..Default::default() };
        let (toks, unterminated) = tokenize(text);
        let mut f = Fields { today: parse_date(&self.today).unwrap_or(0), ..Default::default() };
        if let Some((s, e)) = unterminated {
            f.add(Level::Error, "unterminated_quote", s, e, &[]);
        }
        if toks.is_empty() {
            out.diagnostics = f.diags;
            return out;
        }
        let (action, mut i) = match Self::command_of(&toks) {
            Ok(command) => command,
            Err(wrong) => {
                // nothing else on the line means anything until the command is right
                f.diags.push(wrong);
                out.diagnostics = f.diags;
                return out;
            }
        };

        let mut rest: Vec<&Tok> = vec![]; // positional arguments for checkout / merge
        while i < toks.len() {
            i = if is_flag(&toks[i]) {
                self.read_flag(&mut f, &toks, i)
            } else if action != "commit" {
                rest.push(&toks[i]);
                i + 1
            } else {
                self.read_word(&mut f, &toks, i)
            };
        }

        f.span = (toks[0].start, toks[toks.len() - 1].end);
        out.action = action;
        out.spans = std::mem::take(&mut f.spans);
        match action {
            "checkout" => self.finish_checkout(&mut out, &mut f, &rest),
            "merge" => self.finish_merge(&mut out, &mut f, &rest),
            _ => self.finish_commit(&mut out, &mut f),
        }
        out.diagnostics = f.diags;
        out
    }

    /// `git checkout <project or path>`: HEAD moves there. A bare name that isn't a project is looked
    /// for inside HEAD's project.
    fn finish_checkout(&self, out: &mut Parsed, f: &mut Fields, rest: &[&Tok]) {
        let (span_start, span_end) = f.span;
        let Some(target) = rest.first() else {
            f.add(Level::Error, "missing_value", span_start, span_end, &[("flag", "checkout".to_string())]);
            return;
        };
        let inside_head = || self.head_project().and_then(|h| self.project(&format!("{}/{}", self.path(h), target.text)));
        match self.project(&target.text).or_else(inside_head) {
            Some(c) => out.project_id = Some(c.id.clone()),
            None => {
                let paths: Vec<String> = self.projects.iter().map(|c| self.path(c)).collect();
                let sug = closest(&target.text, paths.iter().map(String::as_str)).unwrap_or_default();
                f.add(Level::Error, "unknown_project", target.start, target.end, &[("text", target.text.clone()), ("suggestion", sug)]);
            }
        }
    }

    fn finish_merge<'a>(&'a self, out: &mut Parsed, f: &mut Fields<'a>, rest: &[&Tok]) {
        let (span_start, span_end) = f.span;
        let [a, b] = rest else {
            f.add(Level::Error, "merge_needs_two", span_start, span_end, &[]);
            return;
        };
        let (src, dst) = (self.node_ref(f, a), self.node_ref(f, b));
        let (Some((src, src_name)), Some((dst, dst_name))) = (src, dst) else { return };
        let args = [("title", dst_name), ("other", src_name.clone())];
        match self.graph().can_wait(&dst, &src) {
            Err(Rule::SelfRef) => f.add(Level::Error, "self_ref", a.start, b.end, &[("title", src_name)]),
            Err(Rule::OwnTree) => f.add(Level::Error, "own_tree", a.start, b.end, &args),
            Err(Rule::DepCycle) => f.add(Level::Error, "cycle", a.start, b.end, &args),
            Err(_) => {}
            Ok(()) => {
                if self.deps.iter().any(|(i, d)| *i == dst && *d == src) {
                    f.add(Level::Warning, "already_merged", a.start, b.end, &args);
                }
                out.after = vec![src];
                out.item_id = Some(dst);
            }
        }
    }

    fn kind_of(&self, text: &str) -> Option<String> {
        let w = norm(text);
        self.names.kinds.iter().find(|(k, words)| **k == w || words.iter().any(|x| norm(x) == w)).map(|(k, _)| k.clone())
    }

    fn finish_commit(&self, out: &mut Parsed, f: &mut Fields) {
        let span = f.span;
        out.title = f.titles.join(" ");
        if out.title.is_empty() {
            push(&mut f.diags, Level::Error, "missing_title", span, &[]);
        }
        let mut explicit = vec![];
        let project = self.pick_project(out, f, &mut explicit);
        self.check_parent(out, f, &mut explicit);
        self.pick_due(out, f, &mut explicit);
        self.pick_scalars(out, f, &mut explicit);
        self.check_waits(out, f, project.as_ref());
        out.explicit = explicit;
    }

    /// Project: typed, else the parent's, else HEAD's, else the only one there is.
    fn pick_project(&self, out: &mut Parsed, f: &mut Fields, explicit: &mut Vec<&'static str>) -> Option<String> {
        let span = f.span;
        let project = if f.new_project.is_some() {
            None
        } else {
            match (f.project, f.parent) {
                (Some(c), _) => {
                    explicit.push("project");
                    Some(c.id.clone())
                }
                (None, Some(p)) => Some(p.project_id.clone()),
                _ => self.head_project().map(|c| c.id.clone()).or_else(|| self.projects.first().map(|c| c.id.clone())),
            }
        };
        if let Some((code, s, e)) = &f.new_project {
            explicit.push("project");
            self.new_project(out, &mut f.diags, code, (*s, *e));
            if let Some(p) = f.parent {
                // a brand-new project has no items to be a subtask of
                push(&mut f.diags, Level::Error, "parent_other_project", span, &[("title", p.title.clone())]);
            }
        } else if project.is_none() {
            push(&mut f.diags, Level::Error, "needs_project", span, &[]);
        }
        out.project_id = project.clone();
        project
    }

    /// A project the line makes: top-level, or (a path) inside the project its path names, if that
    /// one exists and has room for another level.
    fn new_project(&self, out: &mut Parsed, diags: &mut Vec<Diag>, code: &str, span: (usize, usize)) {
        let Some((up, name)) = code.rsplit_once('/') else {
            out.new_project = Some(code.to_string());
            push(diags, Level::Hint, "new_project", span, &[("code", code.to_string())]);
            return;
        };
        let Some(parent) = self.project(up) else {
            let paths: Vec<String> = self.projects.iter().map(|c| self.path(c)).collect();
            let sug = closest(up, paths.iter().map(String::as_str)).unwrap_or_default();
            push(diags, Level::Error, "unknown_project", span, &[("text", up.to_string()), ("suggestion", sug)]);
            return;
        };
        if self.depth(parent) >= MAX_DEPTH {
            push(diags, Level::Error, "too_deep", span, &[("title", self.path(parent))]);
        }
        out.new_project = Some(name.to_string());
        out.new_project_in = Some(parent.id.clone());
        push(diags, Level::Hint, "new_project", span, &[("code", code.to_string())]);
    }

    fn check_parent(&self, out: &mut Parsed, f: &mut Fields, explicit: &mut Vec<&'static str>) {
        let (span, Some(p)) = (f.span, f.parent) else { return };
        explicit.push("parent");
        out.parent_id = Some(p.id.clone());
        if self.tree().can_nest(None, &p.id) == Err(Rule::TooDeep) {
            push(&mut f.diags, Level::Error, "too_deep", span, &[("title", p.title.clone())]);
        }
        if f.project.is_some_and(|c| c.id != p.project_id) {
            push(&mut f.diags, Level::Error, "parent_other_project", span, &[("title", p.title.clone())]);
        }
    }

    /// Due: typed, else the parent's, else a week from today.
    fn pick_due(&self, out: &mut Parsed, f: &mut Fields, explicit: &mut Vec<&'static str>) {
        let today = f.today;
        let mut due_date = None;
        if let Some((fixed, s, e)) = &f.due {
            explicit.push("due");
            due_date = if fixed.is_empty() { None } else { Some(fixed.clone()) };
            if f.dated && fixed.is_empty() {
                due_date = self.resolve(f.parts);
                if due_date.is_none() {
                    push(&mut f.diags, Level::Error, "bad_date", (*s, *e), &[("text", String::new())]);
                }
            }
            if let Some(d) = &due_date {
                if parse_date(d).is_some_and(|z| z < today) {
                    push(&mut f.diags, Level::Error, "date_past", (*s, *e), &[("date", d.clone())]);
                } else if parse_date(d).is_some_and(|z| z - today > FAR_DAYS) {
                    // nearly always a mistyped year; the planner would only plan it at the edge of its window
                    push(&mut f.diags, Level::Error, "date_far", (*s, *e), &[("date", d.clone())]);
                }
            }
        }
        let default_due = f.parent.map_or_else(|| fmt_date(today + 7), |p| p.due.clone());
        out.due = due_date.unwrap_or(default_due);
    }

    /// Length, kind and difficulty: typed, else the parent's kind, else the defaults.
    fn pick_scalars(&self, out: &mut Parsed, f: &mut Fields, explicit: &mut Vec<&'static str>) {
        out.minutes = if f.minutes > 0 { f.minutes } else { 120 };
        if f.minutes > 0 {
            explicit.push("minutes");
        }
        if f.minutes > 60_000 {
            push(&mut f.diags, Level::Error, "bad_duration", f.span, &[("text", format!("{}m", f.minutes))]);
        }
        out.kind = f.kind.clone().or_else(|| f.parent.map(|p| p.kind.clone())).unwrap_or_else(|| "assignment".into());
        if f.kind.is_some() {
            explicit.push("kind");
        }
        out.difficulty = f.difficulty.unwrap_or(3);
        if f.difficulty.is_some() {
            explicit.push("difficulty");
        }
    }

    /// Waits, and the warnings that come with them.
    fn check_waits(&self, out: &mut Parsed, f: &mut Fields, project: Option<&String>) {
        let span = f.span;
        out.after = f.after.iter().map(|a| a.id.clone()).chain(f.after_projects.iter().map(|c| c.id.clone())).collect();
        for a in &f.after {
            if a.due > out.due {
                push(&mut f.diags, Level::Warning, "dep_due_later", span, &[("title", a.title.clone()), ("due", a.due.clone())]);
            }
        }
        if let Some(p) = f.parent.filter(|p| p.due < out.due) {
            push(&mut f.diags, Level::Warning, "subtask_after_parent", span, &[("title", p.title.clone()), ("due", p.due.clone())]);
        }
        let duplicate = |c: &String| self.items.iter().any(|i| &i.project_id == c && norm(&i.title) == norm(&out.title) && !out.title.is_empty());
        if project.is_some_and(duplicate) {
            push(&mut f.diags, Level::Warning, "duplicate_title", span, &[("title", out.title.clone())]);
        }
    }
}

fn push(diags: &mut Vec<Diag>, level: Level, code: &'static str, (start, end): (usize, usize), args: &[(&'static str, String)]) {
    diags.push(Diag { level, code, start, end, args: args.iter().cloned().collect() });
}


/// What the line has said so far, and what's wrong with it.
#[derive(Default)]
struct Fields<'a> {
    titles: Vec<String>,
    minutes: u32,
    kind: Option<String>,
    difficulty: Option<u8>,
    project: Option<&'a ProjectIn>,
    new_project: Option<(String, usize, usize)>,
    parent: Option<&'a ItemIn>,
    after: Vec<&'a ItemIn>,
    after_projects: Vec<&'a ProjectIn>,
    due: Option<(String, usize, usize)>,
    parts: DateParts,
    dated: bool,
    today: i64,
    /// The whole line.
    span: (usize, usize),
    spans: HashMap<&'static str, (usize, usize)>,
    diags: Vec<Diag>,
}

impl Fields<'_> {
    fn add(&mut self, level: Level, code: &'static str, start: usize, end: usize, args: &[(&'static str, String)]) {
        self.diags.push(Diag { level, code, start, end, args: args.iter().cloned().collect() });
    }

    /// A part typed in several pieces (a title in words, "2h 30m") spans from the first to the last.
    fn mark(&mut self, key: &'static str, start: usize, end: usize) {
        self.spans.entry(key).and_modify(|x| x.1 = end).or_insert((start, end));
    }

    fn title(&mut self, t: &Tok) {
        self.mark("title", t.start, t.end);
        self.titles.push(t.text.clone());
    }

    fn set_due(&mut self, p: DateParts, rel: Option<i64>, start: usize, end: usize) {
        if let Some(r) = rel {
            self.due = Some((fmt_date(self.today + r), start, end));
        } else {
            self.parts = p;
            self.dated = true;
            self.due = Some((String::new(), start, end));
        }
    }

    fn set_difficulty(&mut self, digits: &str, t: &Tok) {
        match digits.parse::<u8>() {
            Ok(d) if (1..=5).contains(&d) => self.difficulty = Some(d),
            _ => self.add(Level::Error, "bad_difficulty", t.start, t.end, &[("text", t.text.clone())]),
        }
    }
}

// ---- Suggestions -------------------------------------------------------------------------------

/// One row of the menu under the commit line.
#[derive(Serialize, Debug, PartialEq, Clone)]
pub struct Suggestion {
    /// "command" | "option" | "item" | "project" | "kind" | "date" | "duration" | "difficulty"
    pub kind: &'static str,
    /// Replaces `start..end` of the line; it carries its own trailing space or open quote.
    pub insert: String,
    pub label: String,
    /// The item or project it stands for, so the page can show details.
    pub id: Option<String>,
    /// An option's key, a resolved date, a kind's key …
    pub value: Option<String>,
    /// Accepting it asks for a value next (an option was chosen), so the menu stays open.
    pub reopen: bool,
}

#[derive(Serialize, Debug, Default, PartialEq)]
pub struct Completion {
    /// UTF-16 span of the word being typed.
    pub start: usize,
    pub end: usize,
    pub items: Vec<Suggestion>,
}

/// (key, flag form, easy form): what choosing an option writes, in either dialect.
const OPTIONS: [(&str, &str, &str); 7] = [
    ("due", "-d ", "-d "),
    ("minutes", "-e ", "-e "),
    ("project", "-c ", "@"),
    ("kind", "-k ", "-k "),
    ("parent", "-p \"", "in \""),
    ("after", "-a \"", "after \""),
    ("difficulty", "-D ", "!"),
];
const DURATIONS: [&str; 6] = ["30m", "1h", "1h30", "2h", "3h", "4h"];

/// The options the line hasn't used yet, written as flags in a git line and as words in an easy one.
/// `after` stays: an item can wait for several.
fn options_left(p: &Parsed, git: bool) -> Vec<Suggestion> {
    OPTIONS
        .iter()
        .filter(|(key, ..)| !(p.explicit.contains(key) && *key != "after"))
        .map(|(key, flag, easy)| {
            let mut r = row("option", (if git { flag } else { easy }).to_string(), *key);
            (r.value, r.reopen) = (Some((*key).to_string()), true);
            r
        })
        .collect()
}

/// Byte offset of a UTF-16 offset.
fn byte_at(s: &str, utf16: usize) -> usize {
    let mut u = 0;
    for (b, c) in s.char_indices() {
        if u >= utf16 {
            return b;
        }
        u += c.len_utf16();
    }
    s.len()
}

/// Keeps what matches `q` (accents and case ignored): words that start with it first, then, if
/// `inside`, words that merely contain it.
fn narrow(rows: Vec<Suggestion>, q: &str, inside: bool) -> Vec<Suggestion> {
    if q.is_empty() {
        return rows;
    }
    let (starts, rest): (Vec<_>, Vec<_>) = rows.into_iter().partition(|r| norm(&r.label).starts_with(q));
    let rest = rest.into_iter().filter(|r| inside && norm(&r.label).contains(q));
    starts.into_iter().chain(rest).collect()
}

fn row(kind: &'static str, insert: String, label: impl Into<String>) -> Suggestion {
    Suggestion { kind, insert, label: label.into(), id: None, value: None, reopen: false }
}

/// A value written after a flag or `@`: quoted when it has a space in it.
fn spoken(s: &str) -> String {
    if s.contains(char::is_whitespace) {
        format!("\"{}\"", s.replace(is_quote, ""))
    } else {
        s.to_string()
    }
}

impl Context {
    /// What could be typed at `cursor` (a UTF-16 offset), judged by the line up to the cursor.
    pub fn complete(&self, text: &str, cursor: usize) -> Completion {
        let prefix = &text[..byte_at(text, cursor)];
        let end = prefix.encode_utf16().count();
        let (toks, unterminated) = tokenize(prefix);
        let spaced = prefix.chars().last().is_none_or(char::is_whitespace);

        // the word being typed: from its first character (an open quote's included) to the cursor
        let (start, word, open) = if let Some((s, _)) = unterminated {
            (s, prefix[byte_at(prefix, s)..].chars().skip(1).collect::<String>(), true)
        } else if spaced {
            (end, String::new(), false)
        } else {
            match toks.last() {
                Some(t) if !t.quoted => (t.start, t.text.clone(), false),
                _ => return Completion { start: end, end, items: vec![] }, // just closed a quote
            }
        };
        let in_toks = if open { !word.trim().is_empty() } else { !spaced };
        let before = &toks[..toks.len() - usize::from(in_toks)];
        let p = self.parse(&prefix[..byte_at(prefix, start)]);
        let items = self.suggest(before, &word, open, &p);
        Completion { start, end, items }
    }

    fn suggest(&self, before: &[Tok], word: &str, open: bool, p: &Parsed) -> Vec<Suggestion> {
        let q = norm(word.trim_start_matches(['@', '#', '!', '/']));
        let first = before.first().filter(|t| !t.quoted);
        let git = first.is_some_and(|t| t.text.eq_ignore_ascii_case("git") || t.text.starts_with('/'));
        let prev = before.last().filter(|t| !t.quoted);
        let commands = |slash: bool| -> Vec<Suggestion> {
            let rows = COMMANDS.iter().map(|c| {
                let mut r = row("command", format!("{}{c} ", if slash { "/" } else { "" }), *c);
                r.value = Some((*c).to_string());
                r
            });
            narrow(rows.collect(), &q, false)
        };

        if !open && word.starts_with('/') {
            if before.is_empty() {
                return commands(true);
            }
            return narrow(options_left(p, git), &q, false);
        }
        if !open && word.starts_with('-') {
            let rows = OPTIONS.iter().map(|(key, flag, _)| {
                let mut r = row("option", flag.to_string(), flag.split_whitespace().next().unwrap_or_default());
                (r.value, r.reopen) = (Some((*key).to_string()), true);
                r
            });
            return rows.filter(|r| r.label.starts_with(word)).collect();
        }
        if prev.is_some_and(|t| t.text.eq_ignore_ascii_case("git")) && before.len() == 1 {
            return commands(false);
        }

        // the value a flag or a word like `in` is waiting for
        if let Some(t) = prev {
            if is_flag(t) {
                return match flag(&t.text) {
                    Some('p') => self.items_for(p, true, &q),
                    Some('a') => self.items_for(p, false, &q),
                    Some('c') => self.projects_for(p, &q, ""),
                    Some('k') => self.kinds(&q, false),
                    Some('d') => self.dates(&q, true),
                    Some('e') => narrow(DURATIONS.iter().map(|d| row("duration", format!("{d} "), *d)).collect(), &q, false),
                    Some('D') => self.difficulties(&q, ""),
                    _ => vec![],
                };
            }
            match t.text.to_lowercase().as_str() {
                "in" => return self.items_for(p, true, &q),
                "after" => return self.items_for(p, false, &q),
                _ => {}
            }
        }
        // arguments after the command: `git merge a b` has the command second, `/merge a b` first
        let args = before.iter().skip(if first.is_some_and(|t| t.text.starts_with('/')) { 1 } else { 2 }).filter(|t| !is_flag(t)).count();
        if git && p.action == "merge" && args < 2 {
            return self.items_for(p, false, &q);
        }
        if git && p.action == "checkout" && args == 0 {
            return self.targets(&q);
        }
        if open {
            return vec![]; // a quoted phrase nothing asked for is a title
        }
        // nothing typed for this word yet, after something that makes sense on its own: what could come next
        if word.is_empty() && !before.is_empty() && matches!(p.action, "commit" | "empty") {
            return options_left(p, git);
        }

        match word.chars().next() {
            Some('@') => self.projects_for(p, &q, "@"),
            Some('!') => self.difficulties(&q, "!"),
            // a bare word: only after two characters, and only what it starts, so titles stay quiet
            _ if q.chars().count() >= 2 && matches!(p.action, "commit" | "empty") => {
                let mut rows = self.projects_for(p, &q, "");
                rows.extend(self.kinds(&q, true));
                rows.extend(self.dates(&q, false));
                rows
            }
            _ => vec![],
        }
    }

    /// Open items to name after `in` / `-p` (top-level ones, of the typed project if there is one)
    /// or `after` / `-a` (any, but not the parent or one already waited on). HEAD's project first.
    fn items_for(&self, p: &Parsed, parent: bool, q: &str) -> Vec<Suggestion> {
        let only = (parent && p.explicit.contains(&"project")).then_some(p.project_id.as_deref()).flatten();
        let head = self.head.project.as_deref();
        let mut items: Vec<&ItemIn> = self
            .items
            .iter()
            .filter(|i| !i.done && only.is_none_or(|c| c == i.project_id))
            .filter(|i| if parent { i.parent_id.is_none() } else { !p.after.contains(&i.id) && p.parent_id.as_deref() != Some(i.id.as_str()) })
            .collect();
        items.sort_by(|a, b| (Some(a.project_id.as_str()) != head, &a.due).cmp(&(Some(b.project_id.as_str()) != head, &b.due)));
        // Two items with one title can't be told apart by it: those are written as their hash instead.
        let shared = |i: &ItemIn| i.hash.len() >= 8 && self.items.iter().filter(|j| norm(&j.title) == norm(&i.title)).count() > 1;
        let rows = items.into_iter().map(|i| {
            let said = if shared(i) { i.hash[..8].to_string() } else { i.title.replace(is_quote, "") };
            let mut r = row("item", format!("\"{said}\" "), i.title.clone());
            r.id = Some(i.id.clone());
            r
        });
        narrow(rows.collect(), q, true)
    }

    /// Projects to pick: only the parent's when the line has one. `sigil` is what the value starts with.
    fn projects_for(&self, p: &Parsed, q: &str, sigil: &str) -> Vec<Suggestion> {
        let only = p.parent_id.as_deref().and_then(|id| self.items.iter().find(|i| i.id == id)).map(|i| i.project_id.as_str());
        let head = self.head.project.as_deref();
        let mut projects: Vec<&ProjectIn> = self.projects.iter().filter(|c| only.is_none_or(|o| o == c.id)).collect();
        projects.sort_by_key(|c| Some(c.id.as_str()) != head);
        let rows = projects.into_iter().map(|c| {
            let name = if c.parent_id.is_some() { self.path(c) } else { c.code.clone() };
            let mut r = row("project", format!("{sigil}{} ", spoken(&name)), name);
            r.id = Some(c.id.clone());
            r
        });
        narrow(rows.collect(), q, !sigil.is_empty() || q.is_empty())
    }

    /// For `git checkout`: every project, by its path.
    fn targets(&self, q: &str) -> Vec<Suggestion> {
        let rows = self.projects.iter().map(|c| {
            let name = self.path(c);
            let label = if c.parent_id.is_some() { name.clone() } else { c.code.clone() };
            let mut r = row("project", format!("{name} "), label);
            r.id = Some(c.id.clone());
            r
        });
        narrow(rows.collect(), q, true)
    }

    /// Kinds, written in the app's language (the last name in the list). A bare word never offers "other".
    fn kinds(&self, q: &str, bare: bool) -> Vec<Suggestion> {
        let mut kinds: Vec<(&String, &Vec<String>)> = self.names.kinds.iter().filter(|(k, _)| !(bare && *k == "other")).collect();
        kinds.sort();
        let rows = kinds.into_iter().map(|(k, words)| {
            let w = words.last().unwrap_or(k);
            let mut r = row("kind", format!("{w} "), w.clone());
            r.value = Some(k.clone());
            r
        });
        narrow(rows.collect(), q, !bare)
    }

    fn difficulties(&self, q: &str, sigil: &str) -> Vec<Suggestion> {
        let rows = (1..=5).map(|d| {
            let mut r = row("difficulty", format!("{sigil}{d} "), d.to_string());
            r.value = Some(d.to_string());
            r
        });
        narrow(rows.collect(), q, false)
    }

    /// today / tomorrow, the next seven weekdays, and (once you type) month names. Each carries
    /// the date it would mean.
    fn dates(&self, q: &str, after_flag: bool) -> Vec<Suggestion> {
        let today = parse_date(&self.today).unwrap_or(0);
        let mut rows = vec![];
        // every word you could type matches; with nothing typed yet, one per day (the longest: "tomorrow", not "tmrw")
        let mut rel: Vec<(&String, &i64)> = self.names.relative.iter().collect();
        rel.sort_by(|a, b| a.1.cmp(b.1).then(b.0.len().cmp(&a.0.len())).then(a.0.cmp(b.0)));
        if q.is_empty() {
            rel.dedup_by_key(|(_, d)| **d);
        }
        for (word, days) in rel {
            let mut r = row("date", format!("{word} "), word.clone());
            r.value = Some(fmt_date(today + days));
            rows.push(r);
        }
        for i in 1..=7 {
            let wd = weekday(today + i);
            let Some(name) = self.names.weekdays.get(wd).and_then(|n| n.first()) else { continue };
            let mut r = row("date", format!("{name} "), name.clone());
            r.value = self.resolve(DateParts { weekday: Some(wd), ..DateParts::default() });
            rows.push(r);
        }
        if !q.is_empty() {
            for names in &self.names.months {
                if let Some(name) = names.first() {
                    rows.push(row("date", format!("{name} "), name.clone()));
                }
            }
        }
        narrow(rows, q, after_flag)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ctx() -> Context {
        let week = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
        let fr = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
        let months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
        let it = |id: &str, title: &str, project: &str, due: &str, hash: &str| ItemIn {
            id: id.into(), title: title.into(), project_id: project.into(), parent_id: None, due: due.into(), kind: "assignment".into(), hash: hash.into(), done: false,
        };
        Context {
            today: "2026-11-30".into(), // Monday
            head: Head::default(),
            projects: vec![
                ProjectIn { id: "m".into(), code: "MATH 221".into(), parent_id: None },
                ProjectIn { id: "p".into(), code: "PHIL101".into(), parent_id: None },
                ProjectIn { id: "labs".into(), code: "labs".into(), parent_id: Some("m".into()) },
            ],
            items: vec![
                it("mid", "Midterm 2", "m", "2026-12-10", "a41f2c0e11"),
                it("l5", "Lab 5", "m", "2026-12-03", "3c9d5e1f22"),
                it("proj", "Project", "m", "2026-12-18", "0f88a12d33"),
                it("essay", "Essay", "p", "2026-12-12", "9e1b7c4a44"),
            ],
            deps: vec![],
            names: Names {
                weekdays: week.iter().zip(fr).map(|(e, f)| vec![e.to_string(), f.to_string()]).collect(),
                months: months.iter().map(|m| vec![m.to_string()]).collect(),
                relative: [("today", 0), ("tomorrow", 1), ("demain", 1)].into_iter().map(|(k, v)| (k.to_string(), v)).collect(),
                kinds: [("exam", vec!["exam", "examen"]), ("assignment", vec!["assignment"]), ("reading", vec!["reading"]), ("project", vec!["project"]), ("other", vec!["other"])]
                    .into_iter().map(|(k, v)| (k.to_string(), v.into_iter().map(String::from).collect())).collect(),
            },
        }
    }

    fn codes(p: &Parsed) -> Vec<&'static str> {
        p.diagnostics.iter().map(|d| d.code).collect()
    }

    #[test]
    fn easy_line() {
        let p = ctx().parse("\"Client report\" 6h fri 18 MATH221 exam");
        assert_eq!((p.action, p.title.as_str(), p.minutes, p.due.as_str()), ("commit", "Client report", 360, "2026-12-18"));
        assert_eq!((p.project_id.as_deref(), p.kind.as_str()), (Some("m"), "exam"));
        for e in ["project", "due", "minutes", "kind"] {
            assert!(p.explicit.contains(&e), "{e} was typed");
        }
        assert!(!p.explicit.contains(&"difficulty"));
        assert!(!p.has_error(), "{:?}", p.diagnostics);
    }

    #[test]
    fn git_line_means_the_same() {
        let easy = ctx().parse("\"Lab 6\" 3h fri 19 @MATH221/labs exam !4");
        let git = ctx().parse("git commit -m \"Lab 6\" -e 3h -d fri 19 -c MATH221/labs -k exam -D 4");
        assert!(!git.has_error(), "{:?}", git.diagnostics);
        assert_eq!(easy.project_id.as_deref(), Some("labs"));
        assert_eq!(
            (&easy.title, easy.minutes, &easy.due, &easy.project_id, &easy.kind, easy.difficulty),
            (&git.title, git.minutes, &git.due, &git.project_id, &git.kind, git.difficulty)
        );
    }

    #[test]
    fn durations_dates_and_words_that_only_look_like_dates() {
        let c = ctx();
        assert_eq!(c.parse("x 2h 30m").minutes, 150);
        assert_eq!(c.parse("x 1.5h").minutes, 90);
        assert_eq!(c.parse("x 2h30").minutes, 150);
        assert_eq!(c.parse("x 45min").minutes, 45);
        assert_eq!(c.parse("x fri").due, "2026-12-04");
        assert_eq!(c.parse("x mon").due, "2026-12-07", "a bare weekday never means today");
        assert_eq!(c.parse("x dec 19").due, "2026-12-19");
        assert_eq!(c.parse("x 3 jan").due, "2027-01-03");
        assert_eq!(c.parse("x tomorrow").due, "2026-12-01");
        assert_eq!(c.parse("x ven 4").due, "2026-12-04", "French names work");
        assert_eq!(c.parse("x 2026-12-24").due, "2026-12-24");
        let p = c.parse("Midterm 2 Marketing plan");
        assert_eq!(p.title, "Midterm 2 Marketing plan");
        assert!(p.explicit.is_empty());
        assert_eq!(c.parse("\"Sun lab\" 1h").title, "Sun lab");
    }

    #[test]
    fn defaults_are_reported_not_hidden() {
        let p = ctx().parse("Read chapter 4");
        assert_eq!((p.minutes, p.due.as_str(), p.kind.as_str(), p.difficulty), (120, "2026-12-07", "assignment", 3));
        assert_eq!(p.project_id.as_deref(), Some("m"), "falls back to the first project");
    }

    #[test]
    fn subtasks_inherit_from_their_parent() {
        let p = ctx().parse("\"Lecture 7\" 1h30 in \"Midterm 2\" after \"Lab 5\"");
        assert_eq!(p.parent_id.as_deref(), Some("mid"));
        assert_eq!(p.after, vec!["l5".to_string()]);
        assert_eq!(p.due, "2026-12-10", "due date comes from the parent");
        assert_eq!(p.project_id.as_deref(), Some("m"));
        assert!(!p.has_error(), "{:?}", p.diagnostics);
        // by hash prefix, in git dialect
        let g = ctx().parse("git commit -m \"Lecture 8\" -p a41f -a 3c9d5e");
        assert_eq!((g.parent_id.as_deref(), g.after.clone()), (Some("mid"), vec!["l5".to_string()]));
        // "in" is only a keyword before a reference
        assert_eq!(ctx().parse("Review in class").title, "Review in class");
    }

    #[test]
    fn says_what_is_wrong() {
        let c = ctx();
        assert_eq!(codes(&c.parse("\"Lab 6")), vec!["unterminated_quote"]);
        assert_eq!(codes(&c.parse("git comit -m x")), vec!["unknown_command"]);
        assert_eq!(c.parse("git comit -m x").diagnostics[0].args["suggestion"], "commit");
        assert!(codes(&c.parse("git commit -x foo")).contains(&"unknown_flag"));
        assert_eq!(c.parse("git commit --mesage x").diagnostics[0].args["suggestion"], "--message");
        assert_eq!(codes(&c.parse("git commit -m")), vec!["missing_value", "missing_title"]);
        assert!(codes(&c.parse("git commit -m x -e abc")).contains(&"bad_duration"));
        assert!(codes(&c.parse("git commit -m x -D 9")).contains(&"bad_difficulty"));
        assert!(codes(&c.parse("git commit -m x -k exm")).contains(&"bad_kind"));
        assert!(codes(&c.parse("git commit -m x -d soon")).contains(&"bad_date"));
        assert!(codes(&c.parse("x 2026-01-01")).contains(&"date_past"));
        // a mistyped year is caught before it is committed (today in this test is 2026-11-30)
        assert!(codes(&c.parse("x 2099-10-14")).contains(&"date_far"));
        assert!(!codes(&c.parse("x 2028-06-01")).contains(&"date_far"), "under three years out is fine");
        assert_eq!(c.parse("git commit -m x -c MATH22").diagnostics[0].args["suggestion"], "MATH 221");
        assert!(codes(&c.parse("")).is_empty());
        assert_eq!(codes(&c.parse("1h fri")), vec!["missing_title"]);
        assert_eq!(c.parse("x in \"Midterm 3\"").diagnostics[0].args["suggestion"], "Midterm 2");
    }

    #[test]
    fn warns_about_awkward_but_valid_lines() {
        let c = ctx();
        assert!(codes(&c.parse("\"Lecture\" in \"Midterm 2\" dec 20")).contains(&"subtask_after_parent"));
        assert!(codes(&c.parse("\"Study\" dec 5 after \"Project\"")).contains(&"dep_due_later"));
        assert!(codes(&c.parse("\"Lab 5\" MATH221")).contains(&"duplicate_title"));
        let p = c.parse("x @MATH221/newlane");
        assert_eq!((p.new_project.as_deref(), p.new_project_in.as_deref()), (Some("newlane"), Some("m")));
        assert_eq!(codes(&p), vec!["new_project"]);
        assert!(!p.has_error());
    }

    fn none() -> Context {
        Context { projects: vec![], items: vec![], ..ctx() }
    }

    #[test]
    fn the_first_commit_can_create_its_project() {
        // with no projects, a project-looking word starts one
        let p = none().parse("\"Lab report\" 3h fri 19 MATH221");
        assert_eq!((p.new_project.as_deref(), p.project_id.as_deref()), (Some("MATH221"), None));
        assert!(!p.has_error() && p.explicit.contains(&"project"), "{:?}", p.diagnostics);
        assert_eq!(codes(&p), vec!["new_project"]);
        assert_eq!(none().parse("Essay MATH 221 exam").new_project.as_deref(), Some("MATH 221"));
        assert_eq!(none().parse("Essay MATH 221 exam").title, "Essay");

        // dates and ordinary words are not mistaken for a project
        let p = none().parse("essay apr 15");
        assert_eq!((p.new_project.as_deref(), p.due.as_str()), (None, "2027-04-15"));
        assert_eq!(codes(&p), vec!["needs_project"], "no project and no code: say so, don't open a form");
        assert_eq!(codes(&none().parse("Read chapter 4")), vec!["needs_project"]);
        assert_eq!(none().parse("Lab 12 notes").new_project, None, "a lone word and number is not a code");

        // with projects already, a bare code is just a word; @ or -c names a new project on purpose
        let c = ctx();
        assert_eq!(c.parse("Study CALC101").new_project, None);
        let p = c.parse("\"Lab\" @CALC101");
        assert_eq!((p.new_project.as_deref(), p.new_project_in), (Some("CALC101"), None));
        assert_eq!(c.parse("\"Lab\" @\"ENGL 110\"").new_project.as_deref(), Some("ENGL 110"));
        let p = c.parse("\"Lab\" @MATH221");
        assert_eq!((p.project_id.as_deref(), p.new_project.as_deref()), (Some("m"), None));
        assert_eq!(c.parse("git commit -m x -c CALC101").new_project.as_deref(), Some("CALC101"));
        assert!(codes(&c.parse("git commit -m x -c MATH22")).contains(&"unknown_project"), "a near miss is a typo");
        assert!(codes(&c.parse("x in \"Midterm 2\" @CALC101")).contains(&"parent_other_project"));
    }

    #[test]
    fn sub_items_go_three_levels_deep() {
        let mut c = ctx();
        c.items[1].parent_id = Some("mid".into());
        assert!(!codes(&c.parse("x in \"Lab 5\"")).contains(&"too_deep"), "a third level is fine");
        let l = &c.items[1];
        let deeper = ItemIn { id: "deep".into(), title: "Lab 5 part".into(), parent_id: Some(l.id.clone()), project_id: l.project_id.clone(), due: l.due.clone(), kind: String::new(), hash: "88bb00cc22".into(), done: false };
        c.items.push(deeper);
        assert!(codes(&c.parse("x in \"Lab 5 part\"")).contains(&"too_deep"));
        assert!(codes(&c.parse("x in \"Essay\" MATH221")).contains(&"parent_other_project"));
    }

    #[test]
    fn ambiguous_titles_list_candidates() {
        let mut c = ctx();
        c.items.push(ItemIn { id: "l5b".into(), title: "Lab 5".into(), project_id: "p".into(), parent_id: None, due: "2026-12-04".into(), kind: "assignment".into(), hash: "77aa00bb11".into(), done: false });
        let p = c.parse("x after \"Lab 5\"");
        assert_eq!(p.diagnostics[0].code, "ambiguous_ref");
        assert!(p.diagnostics[0].args["candidates"].contains("3c9d5e1") && p.diagnostics[0].args["candidates"].contains("77aa00b"));
        // with HEAD on a project, that project wins
        c.head.project = Some("p".into());
        assert_eq!(c.parse("x after \"Lab 5\"").after, vec!["l5b".to_string()]);
    }

    #[test]
    fn a_path_names_a_sub_project_and_makes_a_new_one_three_levels_deep_at_most() {
        let mut c = ctx();
        let p = c.parse("x @MATH221/labs/week1");
        assert_eq!((p.new_project.as_deref(), p.new_project_in.as_deref()), (Some("week1"), Some("labs")));
        assert!(!p.has_error(), "{:?}", p.diagnostics);
        c.projects.push(ProjectIn { id: "w1".into(), code: "week1".into(), parent_id: Some("labs".into()) });
        assert_eq!(c.parse("x @MATH221/labs/week1").project_id.as_deref(), Some("w1"));
        assert!(codes(&c.parse("x @MATH221/labs/week1/day1")).contains(&"too_deep"), "a fourth level");
        assert!(codes(&c.parse("x @NOPE/labs")).contains(&"unknown_project"));
        // the same code in two places needs its path
        c.projects.push(ProjectIn { id: "plabs".into(), code: "labs".into(), parent_id: Some("p".into()) });
        assert_eq!(c.parse("x @PHIL101/labs").project_id.as_deref(), Some("plabs"));
        assert!(codes(&c.parse("git checkout labs")).contains(&"unknown_project"));
    }

    #[test]
    fn a_wait_and_a_merge_can_name_a_project() {
        let mut c = ctx();
        let p = c.parse("\"Essay 2\" 2h @PHIL101 after @MATH221/labs");
        assert_eq!(p.after, ["labs"]);
        assert!(codes(&p).iter().all(|d| !d.starts_with("unknown")), "{:?}", codes(&p));
        assert_eq!(c.parse("x -a @PHIL101 -a \"Lab 5\"").after, ["l5", "p"]);
        assert!(codes(&c.parse("x after @nope")).contains(&"unknown_project"));
        // a project waits on an item
        let p = c.parse("git merge \"Essay\" @MATH221");
        assert_eq!((p.action, p.item_id.as_deref(), p.after.clone()), ("merge", Some("m"), vec!["essay".to_string()]));
        // an item can't wait on the project it is in
        assert!(codes(&c.parse("git merge @MATH221 \"Lab 5\"")).contains(&"own_tree"));
        // Essay waits on all of MATH 221, so MATH 221 (or anything in it) waiting on Essay is a loop
        c.deps = vec![("essay".into(), "m".into())];
        assert!(codes(&c.parse("git merge \"Essay\" @MATH221")).contains(&"cycle"));
        assert!(codes(&c.parse("git merge \"Essay\" \"Lab 5\"")).contains(&"cycle"));
        assert!(!codes(&c.parse("git merge \"Essay\" @MATH221/labs")).contains(&"cycle"), "labs holds no work, so it closes no loop");
        assert!(codes(&c.parse("git merge @nope \"Essay\"")).contains(&"unknown_project"));
    }

    #[test]
    fn checkout_and_merge() {
        let mut c = ctx();
        let p = c.parse("git checkout math221/labs");
        assert_eq!((p.action, p.project_id.as_deref()), ("checkout", Some("labs")));
        assert!(codes(&c.parse("git checkout math221/nope")).contains(&"unknown_project"));
        assert!(codes(&c.parse("git checkout CALC1")).contains(&"unknown_project"));
        assert_eq!(c.parse("git checkout labs").project_id.as_deref(), Some("labs"), "a sub-project's code alone, when only one has it");
        c.head.project = Some("labs".into());
        let p = c.parse("\"Lab 7\"");
        assert_eq!(p.project_id.as_deref(), Some("labs"), "a commit lands where HEAD is");

        let p = c.parse("git merge \"Lab 5\" \"Project\"");
        assert_eq!((p.action, p.item_id.as_deref(), p.after.clone()), ("merge", Some("proj"), vec!["l5".to_string()]));
        c.deps.push(("l5".into(), "proj".into())); // Lab 5 already waits on Project
        assert!(codes(&c.parse("git merge \"Lab 5\" \"Project\"")).contains(&"cycle"));
        assert!(codes(&c.parse("git merge \"Lab 5\" \"Lab 5\"")).contains(&"self_ref"));
        assert_eq!(codes(&c.parse("git merge \"Lab 5\"")), vec!["merge_needs_two"]);

        // a sub-item can't wait on its own parent, nor a parent on its sub-item
        c.items[1].parent_id = Some("mid".into()); // Lab 5 is part of Midterm 2
        assert!(codes(&c.parse("git merge \"Midterm 2\" \"Lab 5\"")).contains(&"own_tree"));
        assert!(codes(&c.parse("git merge \"Lab 5\" \"Midterm 2\"")).contains(&"own_tree"));
        // a loop through the tree: Project waits on Midterm 2, so Lab 5 (inside it) can't wait on Project
        c.deps = vec![("proj".into(), "mid".into())];
        assert!(codes(&c.parse("git merge \"Project\" \"Lab 5\"")).contains(&"cycle"));
    }

    #[test]
    fn spans_are_utf16_offsets() {
        let p = ctx().parse("“Café” 2h xyz git");
        assert!(p.diagnostics.is_empty());
        let p = ctx().parse("é -x");
        assert_eq!((p.diagnostics[0].start, p.diagnostics[0].end), (2, 4));
        let p = ctx().parse("😀 -x"); // an emoji is two UTF-16 units
        assert_eq!((p.diagnostics[0].start, p.diagnostics[0].end), (3, 5));
    }

    // ---- suggestions ----

    fn labels(c: &Completion) -> Vec<&str> {
        c.items.iter().map(|r| r.label.as_str()).collect()
    }
    fn at_end(c: &Context, text: &str) -> Completion {
        c.complete(text, text.encode_utf16().count())
    }

    #[test]
    fn a_slash_lists_the_commands_and_narrows() {
        let c = ctx();
        assert_eq!(labels(&at_end(&c, "/")), ["commit", "checkout", "merge"]);
        let r = at_end(&c, "/ch");
        assert_eq!(labels(&r), ["checkout"]);
        assert_eq!((r.start, r.end, r.items[0].insert.as_str()), (0, 3, "/checkout "));
        assert_eq!(labels(&at_end(&c, "git ")).len(), 3);
        assert_eq!(at_end(&c, "git ch").items[0].insert, "checkout ");
    }

    #[test]
    fn a_slash_command_means_the_git_command() {
        let c = ctx();
        let (slash, git) = (c.parse("/checkout MATH221"), c.parse("git checkout MATH221"));
        assert_eq!((slash.action, &slash.project_id, slash.has_error()), (git.action, &git.project_id, false));
        assert_eq!(slash.action, "checkout");
        assert!(codes(&c.parse("/chekout MATH221")).contains(&"unknown_command"));
    }

    #[test]
    fn a_slash_later_in_the_line_lists_the_options_still_unused() {
        let c = ctx();
        let all = at_end(&c, "\"Lab\" /");
        assert_eq!(all.items.len(), 7);
        assert!(all.items.iter().all(|r| r.reopen));
        let by = |r: &Completion, key: &str| r.items.iter().find(|i| i.value.as_deref() == Some(key)).map(|i| i.insert.clone());
        assert_eq!(by(&all, "parent").as_deref(), Some("in \""));
        assert_eq!(by(&at_end(&c, "git commit -m x /"), "parent").as_deref(), Some("-p \""));
        let set = at_end(&c, "\"Lab\" @MATH221 /");
        assert_eq!(by(&set, "project"), None);
        assert_eq!(by(&set, "after").as_deref(), Some("after \""));
        assert_eq!(labels(&at_end(&c, "\"Lab\" /di")), ["difficulty"]);
        assert!(labels(&at_end(&c, "git commit -")).contains(&"-p"));
    }

    #[test]
    fn items_are_offered_after_in_after_and_the_flags() {
        let mut c = ctx();
        let r = at_end(&c, "\"x\" in \"Mid");
        assert_eq!((labels(&r), r.start, r.items[0].insert.as_str()), (vec!["Midterm 2"], 7, "\"Midterm 2\" "));
        assert_eq!(labels(&at_end(&c, "x after ")), ["Lab 5", "Midterm 2", "Essay", "Project"]);
        // everything it could join, before a single letter is typed
        assert_eq!(labels(&at_end(&c, "git commit -m x -p ")), ["Lab 5", "Midterm 2", "Essay", "Project"]);
        assert_eq!(labels(&at_end(&c, "git commit -m x -c MATH221 -p ")), ["Lab 5", "Midterm 2", "Project"]);
        // the parent isn't offered to wait for, and what it already waits for isn't offered twice
        assert_eq!(labels(&at_end(&c, "git commit -m x -p \"Midterm 2\" -a ")), ["Lab 5", "Essay", "Project"]);
        assert_eq!(labels(&at_end(&c, "git commit -m x -a \"Lab 5\" -a ")), ["Midterm 2", "Essay", "Project"]);
        // subtasks can't be parents; done items are never offered
        c.items[1].parent_id = Some("mid".into());
        c.items[3].done = true;
        assert_eq!(labels(&at_end(&c, "git commit -m x -p ")), ["Midterm 2", "Project"]);
        assert_eq!(labels(&at_end(&c, "git commit -m x -a ")), ["Lab 5", "Midterm 2", "Project"]);
    }

    #[test]
    fn projects_are_limited_to_where_the_parent_lives() {
        let c = ctx();
        assert_eq!(labels(&at_end(&c, "git commit -m x -c ")), ["MATH 221", "PHIL101", "MATH221/labs"], "a sub-project by its path");
        assert_eq!(labels(&at_end(&c, "git commit -m x -p \"Midterm 2\" -c ")), ["MATH 221"]);
        let r = at_end(&c, "@ma");
        assert_eq!((labels(&r), r.items[0].insert.as_str()), (vec!["MATH 221", "MATH221/labs"], "@\"MATH 221\" "));
        assert_eq!(labels(&at_end(&c, "@")).len(), 3);
    }

    #[test]
    fn bare_words_offer_projects_kinds_and_dates_but_titles_stay_quiet() {
        let c = ctx();
        let fri = at_end(&c, "x fri");
        assert_eq!((labels(&fri), fri.items[0].value.as_deref()), (vec!["friday"], Some("2026-12-04")));
        assert_eq!(at_end(&c, "x tom").items[0].value.as_deref(), Some("2026-12-01"));
        assert_eq!(at_end(&c, "x dem").items[0].label, "demain");
        let kind = at_end(&c, "x ex");
        assert_eq!((labels(&kind), kind.items[0].value.as_deref()), (vec!["examen"], Some("exam")));
        assert_eq!(labels(&at_end(&c, "x ph")), ["PHIL101"]);
        assert!(at_end(&c, "Lab").items.is_empty());
        assert!(at_end(&c, "Lab report").items.is_empty());
        assert!(at_end(&c, "x f").items.is_empty(), "one letter is too little");
        assert!(at_end(&c, "\"fri").items.is_empty(), "inside a quoted title nothing is offered");
        // values after their flags need no letters at all
        assert_eq!(at_end(&c, "x -d ").items[0].label, "today");
        assert_eq!(labels(&at_end(&c, "x -D ")), ["1", "2", "3", "4", "5"]);
        assert!(labels(&at_end(&c, "x -e ")).contains(&"2h"));
    }

    #[test]
    fn checkout_and_merge_offer_what_they_take() {
        let c = ctx();
        assert_eq!(labels(&at_end(&c, "git checkout ma")), ["MATH 221", "MATH221/labs"]);
        assert_eq!(labels(&at_end(&c, "/checkout ")).len(), 3);
        assert_eq!(labels(&at_end(&c, "git merge ")).len(), 4);
        assert_eq!(labels(&at_end(&c, "git merge \"Lab 5\" ")).len(), 4);
        assert!(at_end(&c, "git merge \"Lab 5\" \"Project\" ").items.is_empty());
    }

    #[test]
    fn suggestion_spans_are_utf16_and_follow_the_cursor() {
        let c = ctx();
        assert_eq!(at_end(&c, "é in \"Mid").start, 5);
        let r = c.complete("@ma later", 3);
        assert_eq!((labels(&r), r.start, r.end), (vec!["MATH 221", "MATH221/labs"], 0, 3));
        assert!(c.complete("\"x\"", 3).items.is_empty(), "right after a closed quote there is nothing to complete");
    }

    #[test]
    fn spans_say_where_each_part_was_typed() {
        let c = ctx();
        let easy = "\"Lab 6\" 3h fri 19 @MATH221 in \"Midterm 2\" after \"Lab 5\" !4 exam";
        let p = c.parse(easy);
        let at = |p: &Parsed, t: &str, k: &str| p.spans.get(k).map(|(s, e)| t[*s..*e].to_string());
        for (k, want) in [("title", "\"Lab 6\""), ("minutes", "3h"), ("due", "fri 19"), ("project", "@MATH221"), ("parent", "in \"Midterm 2\""), ("after", "after \"Lab 5\""), ("difficulty", "!4"), ("kind", "exam")] {
            assert_eq!(at(&p, easy, k).as_deref(), Some(want), "{k}");
        }
        let git = "git commit -m \"Lab 6\" -e 3h -d tomorrow -c MATH221 -p \"Midterm 2\" -D 4";
        let g = c.parse(git);
        for (k, want) in [("title", "-m \"Lab 6\""), ("minutes", "-e 3h"), ("due", "-d tomorrow"), ("project", "-c MATH221"), ("parent", "-p \"Midterm 2\""), ("difficulty", "-D 4")] {
            assert_eq!(at(&g, git, k).as_deref(), Some(want), "{k}");
        }
        // words of a title and pieces of a duration are one span each
        let p = c.parse("Lab report 2h 30m");
        assert_eq!(at(&p, "Lab report 2h 30m", "title").as_deref(), Some("Lab report"));
        assert_eq!(at(&p, "Lab report 2h 30m", "minutes").as_deref(), Some("2h 30m"));
        assert!(!c.parse("x").spans.contains_key("due"), "what was not typed has no span");
    }

    #[test]
    fn with_nothing_typed_for_the_word_the_options_not_used_yet_are_offered() {
        let c = ctx();
        let keys = |t: &str| at_end(&c, t).items.iter().filter_map(|r| r.value.clone()).collect::<Vec<_>>();
        // git format: what the line has leaves the list
        let git = keys("git commit -m \"x\" -c \"MATH 221\" ");
        assert!(!git.contains(&"project".to_string()) && git.contains(&"due".to_string()), "{git:?}");
        assert_eq!(at_end(&c, "git commit ").items[0].insert, "-d ");
        // easy format: the same, as words
        let easy = at_end(&c, "\"Lab\" 1h ");
        assert!(easy.items.iter().all(|r| r.value.as_deref() != Some("minutes")));
        assert_eq!(easy.items.iter().find(|r| r.value.as_deref() == Some("parent")).map(|r| r.insert.as_str()), Some("in \""));
        assert_eq!(easy.items.iter().find(|r| r.value.as_deref() == Some("project")).map(|r| r.insert.as_str()), Some("@"));
        assert_eq!((easy.start, easy.end), (9, 9), "it inserts at the cursor");
        // an empty line offers nothing (Tab should still leave the field), and a flag waiting for its value offers values
        assert!(at_end(&c, "").items.is_empty());
        assert_eq!(at_end(&c, "x -c ").items[0].kind, "project");
        // other commands take their own arguments, not options
        assert!(at_end(&c, "git merge \"Lab 5\" \"Project\" ").items.is_empty());
    }

    /// What the page does on Tab: replace the typed word (a UTF-16 span) with the suggestion.
    fn tab(text: &str, c: &Completion, s: &Suggestion) -> String {
        let u: Vec<u16> = text.encode_utf16().collect();
        let mut out: Vec<u16> = u[..c.start.min(u.len())].to_vec();
        out.extend(s.insert.encode_utf16());
        out.extend(&u[c.end.min(u.len())..]);
        String::from_utf16(&out).unwrap()
    }

    #[test]
    fn tabbing_through_suggestions_never_panics_even_with_accents_and_emoji() {
        let mut odd = ctx();
        odd.projects[0].code = "MÀTH 221".into();
        odd.projects.push(ProjectIn { id: "z".into(), code: "日本語 1".into(), parent_id: None });
        odd.projects[2].code = "labös".into();
        odd.items[0].title = "Étude 📚 \"quoted\" lab".into();
        odd.items[1].title = "😀".into();
        for c in [ctx(), odd] {
            let mut seen = std::collections::HashSet::new();
            let mut frontier: Vec<String> = ["/", "", "git commit ", "\"", "/commit ", "@", "in \"", "-p \"", "É", "📚"].iter().map(|s| s.to_string()).collect();
            for _ in 0..12 {
                let mut next = vec![];
                for t in &frontier {
                    let cursor = t.encode_utf16().count();
                    let comp = c.complete(t, cursor);
                    let _ = c.parse(t);
                    for s in comp.items.iter().take(5) {
                        let n = tab(t, &comp, s);
                        if seen.insert(n.clone()) {
                            next.push(n);
                        }
                    }
                }
                frontier = next.into_iter().take(600).collect();
            }
            assert!(!seen.is_empty());
        }
    }

    /// Data shapes a real account can have: nothing yet, only finished work, no projects, a HEAD that points
    /// somewhere, parents and waits already there, titles with quotes and flag-like words.
    fn shapes() -> Vec<Context> {
        let mut out = vec![];
        let mut c = ctx();
        c.items.clear();
        out.push(c);
        let mut c = ctx();
        for it in c.items.iter_mut() {
            it.done = true;
        }
        out.push(c);
        let mut c = ctx();
        c.projects.clear();
        out.push(c);
        let mut c = ctx();
        c.head = Head { project: Some("labs".into()) };
        out.push(c);
        let mut c = ctx();
        c.items[1].parent_id = Some("mid".into());
        c.items[2].parent_id = Some("mid".into());
        c.deps = vec![("l5".into(), "proj".into()), ("proj".into(), "essay".into())];
        out.push(c);
        let mut c = ctx();
        c.items[0].title = "-a \"x\" -p".into();
        c.items[1].title = "after in".into();
        c.items[2].title = "".into();
        c.items[3].title = "\"".into();
        out.push(c);
        let mut c = ctx();
        c.items.truncate(1);
        c.projects.truncate(1);
        out.push(c);
        out
    }

    #[test]
    fn plain_tabbing_never_panics_whatever_the_data_looks_like() {
        for c in shapes() {
            // Tab takes the first suggestion, again and again, as a person holding the key does
            for start in ["/", "", "git ", "/commit ", "\"T\" "] {
                let mut t = start.to_string();
                for _ in 0..40 {
                    let comp = c.complete(&t, t.encode_utf16().count());
                    let _ = c.parse(&t);
                    match comp.items.first() {
                        Some(s) => t = tab(&t, &comp, s),
                        None => break,
                    }
                }
            }
            // and every branch of it, a few levels down
            let mut frontier: Vec<String> = vec!["/".into(), "".into(), "git commit ".into()];
            let mut seen = std::collections::HashSet::new();
            for _ in 0..10 {
                let mut next = vec![];
                for t in &frontier {
                    let comp = c.complete(t, t.encode_utf16().count());
                    let _ = c.parse(t);
                    for s in comp.items.iter().take(8) {
                        let n = tab(t, &comp, s);
                        if seen.insert(n.clone()) {
                            next.push(n);
                        }
                    }
                }
                frontier = next.into_iter().take(800).collect();
            }
        }
    }

    #[test]
    fn items_that_share_a_title_are_suggested_by_their_hash_so_the_choice_sticks() {
        let mut c = ctx();
        c.items.push(ItemIn { id: "lab-p".into(), title: "Lab 5".into(), project_id: "p".into(), parent_id: None, due: "2026-12-14".into(), kind: "assignment".into(), hash: "5d2e91c07a".into(), done: false });
        let line = "/commit -m \"X\" -a \"";
        let comp = c.complete(line, line.encode_utf16().count());
        let labs: Vec<&Suggestion> = comp.items.iter().filter(|s| s.label == "Lab 5").collect();
        assert_eq!(labs.len(), 2);
        assert_ne!(labs[0].insert, labs[1].insert, "the two rows say different things");
        // each one, once written, finds its own item
        for s in labs {
            let text = tab(line, &comp, s);
            let p = c.parse(&text);
            assert_eq!(p.after, vec![s.id.clone().unwrap()], "{text}");
            assert!(!p.diagnostics.iter().any(|d| d.code == "ambiguous_ref"), "{text}");
        }
        // and a title nobody shares is still written as its title
        assert!(comp.items.iter().any(|s| s.label == "Essay" && s.insert == "\"Essay\" "));
    }
}
