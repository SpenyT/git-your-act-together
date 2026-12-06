//! Spreads each item's remaining minutes over the days before it's due, under per-day
//! capacity. Greedy earliest-deadline-first, with dependencies: an item that waits on others
//! starts the day after they finish (unless brought along), and what it waits on is pulled
//! earlier so the dependent still fits.
// ponytail: greedy EDF, not optimal; swap for min-cost flow if plans feel wrong.

use crate::{fmt_date, parse_date, weekday};
use serde::{Deserialize, Serialize};
use std::cmp::Reverse;
use std::collections::{BinaryHeap, HashMap, HashSet};

/// Smallest block of work placed on a day (minutes).
const CHUNK: u32 = 30;

/// How many days ahead a plan reaches. A deadline further out is planned as if it fell on the last
/// day, and a pin past it is ignored. Without a bound, one mistyped year (2099) made a 26,000-day
/// plan on every change: 1.5 MB of JSON, about 100 times slower than a normal one. A year and a
/// bit covers any real term.
pub const MAX_DAYS: i64 = 400;

#[derive(Deserialize, Debug)]
pub struct Item {
    pub id: String,
    /// Local due date, "YYYY-MM-DD".
    pub due: String,
    /// est_minutes − logged minutes.
    pub remaining: u32,
    pub difficulty: u8,
    /// Study ends the day before (an exam, or part of one).
    #[serde(default)]
    pub exam: bool,
    /// Ids of items that must be finished first. Ones not in the plan count as finished.
    #[serde(default)]
    pub deps: Vec<String>,
    /// Plan it even though what it waits on isn't done ("bring it along").
    #[serde(default)]
    pub unblocked: bool,
}

#[derive(Deserialize, Debug)]
pub struct Skip {
    pub item_id: String,
    pub date: String,
}

#[derive(Deserialize, Debug)]
pub struct Pin {
    pub item_id: String,
    pub date: String,
    pub minutes: u32,
}

/// A session the previous plan had: the planner offers it its old day again before anything else.
#[derive(Deserialize, Debug)]
pub struct Prev {
    pub item_id: String,
    pub date: String,
    pub minutes: u32,
}

#[derive(Deserialize, Debug)]
pub struct PlanInput {
    pub today: String,
    /// Minutes available per weekday, index 0 = Sunday.
    pub weekly: [u32; 7],
    /// "YYYY-MM-DD" → minutes, replaces the weekly value for that date.
    #[serde(default)]
    pub overrides: HashMap<String, u32>,
    /// Filled by the workspace (see workspace.rs), which knows the tree; empty from the page.
    #[serde(default)]
    pub items: Vec<Item>,
    #[serde(default)]
    pub pins: Vec<Pin>,
    /// Days an item must not be planned on ("skip for now").
    #[serde(default)]
    pub skips: Vec<Skip>,
    /// The sessions of the plan before this change, so what the change doesn't touch stays where it was.
    #[serde(default)]
    pub prev: Vec<Prev>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Chunk {
    pub item_id: String,
    pub minutes: u32,
    pub pinned: bool,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Day {
    pub date: String,
    pub capacity: u32,
    pub used: u32,
    pub chunks: Vec<Chunk>,
}

/// Why work didn't fit.
#[derive(Serialize, Debug, PartialEq, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum Reason {
    /// Not enough free hours before the deadline.
    Capacity,
    /// What it waits on finishes too late to leave room.
    Waiting,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Overload {
    pub item_id: String,
    pub minutes: u32,
    pub reason: Reason,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Plan {
    /// Every day from today through the last scheduled day, empty ones included.
    pub days: Vec<Day>,
    pub overloaded: Vec<Overload>,
    /// Items that wait on each other in a loop; their waits are ignored.
    pub cyclic: Vec<String>,
}

fn date(s: &str) -> Result<i64, String> {
    parse_date(s).ok_or_else(|| format!("invalid date: {s:?}"))
}

impl Day {
    fn free(&self) -> u32 {
        self.capacity.saturating_sub(self.used)
    }

    fn add(&mut self, item_id: &str, minutes: u32, pinned: bool) {
        self.used += minutes;
        match self.chunks.iter_mut().find(|c| c.item_id == item_id && c.pinned == pinned) {
            Some(c) => c.minutes += minutes,
            None => self.chunks.push(Chunk { item_id: item_id.to_string(), minutes, pinned }),
        }
    }
}

struct Job<'a> {
    it: &'a Item,
    /// Last allowed day offset.
    end: i64,
    /// Minutes still to place.
    left: u32,
}

/// deps[j] = the jobs j waits on → rev[d] = the jobs that wait on d.
fn reverse(deps: &[Vec<usize>]) -> Vec<Vec<usize>> {
    let mut rev = vec![vec![]; deps.len()];
    for (j, ds) in deps.iter().enumerate() {
        for &d in ds {
            rev[d].push(j);
        }
    }
    rev
}

/// Jobs that wait on each other in a loop. Peels off jobs that wait on nothing and jobs
/// nobody waits on, repeatedly; what survives is in (or between) loops.
pub(crate) fn in_loops(deps: &[Vec<usize>]) -> Vec<bool> {
    let n = deps.len();
    let rev = reverse(deps);
    let mut alive = vec![true; n];
    let mut indeg: Vec<usize> = deps.iter().map(Vec::len).collect();
    let mut outdeg: Vec<usize> = rev.iter().map(Vec::len).collect();
    let mut stack: Vec<usize> = (0..n).filter(|&j| indeg[j] == 0 || outdeg[j] == 0).collect();
    while let Some(j) = stack.pop() {
        if !alive[j] {
            continue;
        }
        alive[j] = false;
        for &d in &deps[j] {
            if alive[d] {
                outdeg[d] -= 1;
                if outdeg[d] == 0 {
                    stack.push(d);
                }
            }
        }
        for &k in &rev[j] {
            if alive[k] {
                indeg[k] -= 1;
                if indeg[k] == 0 {
                    stack.push(k);
                }
            }
        }
    }
    alive
}

type WindowPins<'a> = (Vec<(i64, &'a Pin)>, HashMap<&'a str, u32>);

/// Pins inside the window, as (day offset, pin), and the minutes pinned per item. Past pins are
/// history (logs cover them); ones past the window can't be shown, so their minutes stay in the
/// item's plan instead.
fn window_pins(input: &PlanInput, today: i64) -> Result<WindowPins<'_>, String> {
    let mut pins = Vec::new();
    let mut pinned_minutes: HashMap<&str, u32> = HashMap::new();
    for p in &input.pins {
        let d = date(&p.date)? - today;
        if (0..MAX_DAYS).contains(&d) {
            *pinned_minutes.entry(&p.item_id).or_default() += p.minutes;
            pins.push((d, p));
        }
    }
    Ok((pins, pinned_minutes))
}

fn make_jobs<'a>(input: &'a PlanInput, today: i64, pinned_minutes: &HashMap<&str, u32>) -> Result<Vec<Job<'a>>, String> {
    let mut jobs = Vec::with_capacity(input.items.len());
    for it in &input.items {
        let due = date(&it.due)? - today;
        // Exams: study ends the day before. Overdue work lands today; work due beyond the window
        // is planned at its edge.
        let end = (if it.exam { due - 1 } else { due }).clamp(0, MAX_DAYS - 1);
        let left = it.remaining.saturating_sub(pinned_minutes.get(it.id.as_str()).copied().unwrap_or(0));
        jobs.push(Job { it, end, left });
    }
    Ok(jobs)
}

/// Who waits on whom, among items that are in the plan.
fn wait_graph(jobs: &[Job], index: &HashMap<&str, usize>) -> Vec<Vec<usize>> {
    jobs.iter()
        .enumerate()
        .map(|(j, job)| {
            if job.it.unblocked {
                return vec![];
            }
            let mut ds: Vec<usize> =
                job.it.deps.iter().filter_map(|d| index.get(d.as_str()).copied()).filter(|&d| d != j).collect();
            ds.sort_unstable();
            ds.dedup();
            ds
        })
        .collect()
}

/// Loops can't be ordered: report them and ignore the waits inside them.
fn drop_loops(jobs: &[Job], deps: &mut [Vec<usize>]) -> Vec<String> {
    let looped = in_loops(deps);
    let mut cyclic: Vec<String> = (0..jobs.len()).filter(|&j| looped[j]).map(|j| jobs[j].it.id.clone()).collect();
    cyclic.sort();
    for ds in deps.iter_mut() {
        ds.retain(|&d| !looped[d]);
    }
    for j in (0..jobs.len()).filter(|&j| looped[j]) {
        deps[j].clear();
    }
    cyclic
}

/// What something waits on must finish before it: pull deadlines earlier along the chain.
fn pull_deadlines(jobs: &mut [Job], deps: &[Vec<usize>]) {
    for _ in 0..jobs.len() {
        let mut changed = false;
        for j in 0..jobs.len() {
            let want = (jobs[j].end - 1).max(0);
            for &d in &deps[j] {
                if jobs[d].end > want {
                    jobs[d].end = want;
                    changed = true;
                }
            }
        }
        if !changed {
            break;
        }
    }
}

fn skipped_days(input: &PlanInput, today: i64, index: &HashMap<&str, usize>) -> Result<HashSet<(usize, usize)>, String> {
    let mut skipped = HashSet::new();
    for s in &input.skips {
        let d = date(&s.date)? - today;
        if let (Some(&j), true) = (index.get(s.item_id.as_str()), d >= 0) {
            skipped.insert((j, d as usize));
        }
    }
    Ok(skipped)
}

/// The days being filled, and what is already on them.
struct Board {
    days: Vec<Day>,
    /// Last day each item has work on, so what waits on it knows where to start.
    last: Vec<Option<i64>>,
    /// What the previous plan had, per item and in date order, cut to what's left to place. These
    /// days are held back from other items until the item's turn, so a change moves only what it must.
    keep: Vec<Vec<(usize, u32)>>,
    reserved: Vec<u32>,
    skipped: HashSet<(usize, usize)>,
}

impl Board {
    fn new(input: &PlanInput, today: i64, jobs: &[Job], pins: &[(i64, &Pin)], index: &HashMap<&str, usize>, skipped: HashSet<(usize, usize)>) -> Self {
        let n = jobs.len();
        let horizon = jobs.iter().map(|j| j.end).chain(pins.iter().map(|p| p.0)).max().unwrap_or(0) + 1;
        let mut days: Vec<Day> = (0..horizon)
            .map(|i| {
                let ds = fmt_date(today + i);
                let capacity = input.overrides.get(&ds).copied().unwrap_or(input.weekly[weekday(today + i)]);
                Day { date: ds, capacity, used: 0, chunks: vec![] }
            })
            .collect();

        let mut last: Vec<Option<i64>> = vec![None; n];
        // Pins go in as-is, even past capacity: the user asked for it.
        for (d, p) in pins {
            days[*d as usize].add(&p.item_id, p.minutes, true);
            if let Some(&j) = index.get(p.item_id.as_str()) {
                last[j] = last[j].max(Some(*d));
            }
        }

        let mut board = Board { reserved: vec![0; days.len()], days, last, keep: vec![vec![]; n], skipped };
        board.hold_previous(input, today, jobs, index);
        board
    }

    fn hold_previous(&mut self, input: &PlanInput, today: i64, jobs: &[Job], index: &HashMap<&str, usize>) {
        let mut offered: Vec<(i64, usize, u32)> = Vec::new();
        for p in &input.prev {
            if let (Some(&j), Ok(d)) = (index.get(p.item_id.as_str()), date(&p.date).map(|d| d - today))
                && (0..=jobs[j].end).contains(&d)
                && !self.skipped.contains(&(j, d as usize))
            {
                offered.push((d, j, p.minutes));
            }
        }
        offered.sort_unstable();
        for (d, j, minutes) in offered {
            let kept: u32 = self.keep[j].iter().map(|c| c.1).sum();
            let (d, left) = (d as usize, jobs[j].left - kept.min(jobs[j].left));
            let m = minutes.min(left);
            if m > 0 && self.days[d].free() >= self.reserved[d] + m {
                self.reserved[d] += m;
                self.keep[j].push((d, m));
            }
        }
    }

    fn put(&mut self, j: usize, id: &str, d: usize, minutes: u32) {
        self.days[d].add(id, minutes, false);
        self.last[j] = self.last[j].max(Some(d as i64));
    }

    /// Place item `j` from day `start` to its deadline, never before `floor`. Returns the minutes
    /// that did not fit.
    fn place(&mut self, j: usize, job: &Job, start: i64, floor: i64) -> u32 {
        let (it, end) = (job.it, job.end);
        let mut left = job.left;

        // First its old days again, where they still fit and still come after what it waits on.
        for (d, m) in std::mem::take(&mut self.keep[j]) {
            self.reserved[d] -= m;
            if d as i64 >= floor && self.days[d].free() >= m {
                self.put(j, &it.id, d, m);
                left -= m;
            }
        }

        // Round-robin one chunk per day. Exams fill from the exam backwards so the
        // leftover lands closest to it; everything else fills front to back.
        let usable = |board: &Board, d: i64| !board.skipped.contains(&(j, d as usize));
        let window: Vec<usize> = if it.exam {
            (start..=end).rev().filter(|&d| usable(self, d)).map(|d| d as usize).collect()
        } else {
            (start..=end).filter(|&d| usable(self, d)).map(|d| d as usize).collect()
        };
        let spill: Vec<usize> = (floor..start).rev().filter(|&d| usable(self, d)).map(|d| d as usize).collect();
        // Days other items still hold from the previous plan are left alone, unless that's the
        // only way to fit: a second pass then takes them.
        for respect in [true, false] {
            let room = |board: &Board, d: usize| board.days[d].free().saturating_sub(if respect { board.reserved[d] } else { 0 });
            while left > 0 {
                let mut placed = false;
                for &d in &window {
                    let m = CHUNK.min(left);
                    if left > 0 && room(self, d) >= m {
                        self.put(j, &it.id, d, m);
                        left -= m;
                        placed = true;
                    }
                }
                if !placed {
                    break;
                }
            }

            // Window full: spill to earlier days (but not before the floor), nearest first.
            for &d in &spill {
                let m = room(self, d).min(left);
                if left == 0 {
                    break;
                }
                if m >= CHUNK.min(left) {
                    self.put(j, &it.id, d, m);
                    left -= m;
                }
            }
        }
        left
    }
}

pub fn plan(input: &PlanInput) -> Result<Plan, String> {
    let today = date(&input.today)?;
    let (pins, pinned_minutes) = window_pins(input, today)?;
    let mut jobs = make_jobs(input, today, &pinned_minutes)?;
    let n = jobs.len();
    let index: HashMap<&str, usize> = input.items.iter().enumerate().map(|(i, it)| (it.id.as_str(), i)).collect();

    let mut deps = wait_graph(&jobs, &index);
    let cyclic = drop_loops(&jobs, &mut deps);
    let rev = reverse(&deps);
    pull_deadlines(&mut jobs, &deps);

    let skipped = skipped_days(input, today, &index)?;
    let mut board = Board::new(input, today, &jobs, &pins, &index, skipped);

    // Earliest deadline first, among items whose prerequisites are already placed.
    let key = |jobs: &[Job], j: usize| Reverse((jobs[j].end, 255 - jobs[j].it.difficulty, jobs[j].it.id.clone(), j));
    let mut waiting_on: Vec<usize> = deps.iter().map(Vec::len).collect();
    let mut ready: BinaryHeap<_> = (0..n).filter(|&j| waiting_on[j] == 0).map(|j| key(&jobs, j)).collect();

    let mut overloaded = vec![];
    while let Some(Reverse((_, _, _, j))) = ready.pop() {
        let (it, end, left) = (jobs[j].it, jobs[j].end, jobs[j].left);
        let difficulty = it.difficulty.clamp(1, 5) as i64;
        // Harder and bigger items start earlier: 4–12 days, or ≥1 day per hour of work.
        let lead = (2 + 2 * difficulty).max(left.div_ceil(60) as i64);
        let natural = (end - lead + 1).max(0);
        // Not before what it waits on is done.
        let floor = deps[j].iter().filter_map(|&d| board.last[d]).max().map_or(0, |d| d + 1);

        let unplaced = board.place(j, &jobs[j], natural.max(floor), floor);
        if unplaced > 0 {
            let reason = if floor > natural { Reason::Waiting } else { Reason::Capacity };
            overloaded.push(Overload { item_id: it.id.clone(), minutes: unplaced, reason });
        }
        for &k in &rev[j] {
            waiting_on[k] -= 1;
            if waiting_on[k] == 0 {
                ready.push(key(&jobs, k));
            }
        }
    }

    Ok(Plan { days: board.days, overloaded, cyclic })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Ceiling for the busy-term test below: about 30 times the 0.7 ms measured locally, so a slow CI runner is fine and only a real regression (say a quadratic loop) trips it.
    #[cfg(not(debug_assertions))]
    const BUDGET_MS: u128 = 20;

    fn item(id: &str, due: &str, remaining: u32, difficulty: u8, exam: bool) -> Item {
        Item { id: id.into(), due: due.into(), remaining, difficulty, exam, deps: vec![], unblocked: false }
    }

    /// An assignment that waits on `deps`.
    fn after(id: &str, due: &str, remaining: u32, deps: &[&str]) -> Item {
        Item { deps: deps.iter().map(|d| d.to_string()).collect(), ..item(id, due, remaining, 2, false) }
    }

    fn input(items: Vec<Item>) -> PlanInput {
        PlanInput {
            today: "2026-11-30".into(), // Monday
            weekly: [120; 7],
            overrides: HashMap::new(),
            items,
            pins: vec![],
            skips: vec![],
            prev: vec![],
        }
    }

    fn placed(plan: &Plan, id: &str) -> u32 {
        plan.days.iter().flat_map(|d| &d.chunks).filter(|c| c.item_id == id).map(|c| c.minutes).sum()
    }

    fn first_day(plan: &Plan, id: &str) -> Option<usize> {
        plan.days.iter().position(|d| d.chunks.iter().any(|c| c.item_id == id))
    }

    fn last_day(plan: &Plan, id: &str) -> Option<usize> {
        plan.days.iter().rposition(|d| d.chunks.iter().any(|c| c.item_id == id))
    }

    #[test]
    fn respects_capacity_and_deadlines() {
        let inp = input(vec![
            item("exam", "2026-12-10", 600, 5, true),
            item("hw", "2026-12-04", 240, 2, false),
            item("read", "2026-12-02", 90, 1, false),
            item("proj", "2026-12-20", 900, 4, false),
        ]);
        let plan = plan(&inp).unwrap();
        for d in &plan.days {
            assert!(d.used <= d.capacity, "{} over capacity", d.date);
            assert_eq!(d.used, d.chunks.iter().map(|c| c.minutes).sum::<u32>());
        }
        assert!(last_day(&plan, "exam").unwrap() <= 9, "exam study must end the day before (offset 9)");
        assert!(last_day(&plan, "hw").unwrap() <= 4);
        assert!(last_day(&plan, "read").unwrap() <= 2);
        for it in &inp.items {
            let over = plan.overloaded.iter().find(|o| o.item_id == it.id).map_or(0, |o| o.minutes);
            assert_eq!(placed(&plan, &it.id) + over, it.remaining, "{} minutes lost", it.id);
        }
    }

    #[test]
    fn reports_overload() {
        let mut inp = input(vec![item("exam", "2026-12-03", 600, 3, true)]);
        inp.weekly = [60; 7];
        let plan = plan(&inp).unwrap();
        // Days available: Nov 30, Dec 1, Dec 2 → 180 minutes.
        assert_eq!(placed(&plan, "exam"), 180);
        assert_eq!(plan.overloaded, vec![Overload { item_id: "exam".into(), minutes: 420, reason: Reason::Capacity }]);
    }

    #[test]
    fn honors_overrides_and_pins() {
        let mut inp = input(vec![item("hw", "2026-12-05", 300, 3, false)]);
        inp.overrides.insert("2026-12-01".into(), 0);
        inp.pins.push(Pin { item_id: "hw".into(), date: "2026-12-03".into(), minutes: 100 });
        inp.pins.push(Pin { item_id: "hw".into(), date: "2026-11-01".into(), minutes: 999 }); // past: ignored
        let plan = plan(&inp).unwrap();
        assert!(plan.days[1].chunks.is_empty(), "override day must stay empty");
        assert!(plan.days[3].chunks.contains(&Chunk { item_id: "hw".into(), minutes: 100, pinned: true }));
        assert_eq!(placed(&plan, "hw"), 300, "pinned minutes count toward the item");
        assert!(plan.overloaded.is_empty());
    }

    #[test]
    fn overdue_lands_today_and_output_is_deterministic() {
        let inp = input(vec![
            item("late", "2026-11-20", 60, 2, false),
            item("b", "2026-12-02", 60, 2, false),
            item("a", "2026-12-02", 60, 2, false),
        ]);
        let p = plan(&inp).unwrap();
        assert_eq!(p.days[0].chunks[0].item_id, "late");
        assert_eq!(p, plan(&inp).unwrap());
        assert!(plan(&PlanInput { today: "nope".into(), ..input(vec![]) }).is_err());
    }

    #[test]
    fn waits_for_what_it_depends_on() {
        let p = plan(&input(vec![after("a", "2026-12-04", 120, &[]), after("b", "2026-12-10", 120, &["a"])])).unwrap();
        assert!(p.overloaded.is_empty() && p.cyclic.is_empty());
        assert!(first_day(&p, "b").unwrap() > last_day(&p, "a").unwrap(), "b starts after a is finished");
        assert_eq!(placed(&p, "b"), 120);
    }

    #[test]
    fn a_requirement_pinned_later_pushes_what_waits_on_it_but_not_its_own_pins() {
        let mut inp = input(vec![after("a", "2026-12-10", 120, &[]), after("b", "2026-12-12", 240, &["a"])]);
        inp.pins.push(Pin { item_id: "a".into(), date: "2026-12-07".into(), minutes: 60 });
        inp.pins.push(Pin { item_id: "b".into(), date: "2026-12-04".into(), minutes: 60 });
        let p = plan(&inp).unwrap();
        let free: Vec<usize> = p.days.iter().enumerate().filter(|(_, d)| d.chunks.iter().any(|c| c.item_id == "b" && !c.pinned)).map(|(i, _)| i).collect();
        let a_end = last_day(&p, "a").unwrap();
        assert!(a_end >= 7, "a ends on or after its pinned day");
        assert!(free.iter().all(|&i| i > a_end), "b's unpinned work starts after a ends");
        assert!(p.days[4].chunks.contains(&Chunk { item_id: "b".into(), minutes: 60, pinned: true }), "b's own pin stays where the user put it");
        assert_eq!(placed(&p, "b"), 240);
    }

    #[test]
    fn waits_for_every_dependency_of_a_fan_in() {
        let p = plan(&input(vec![
            after("l1", "2026-12-03", 60, &[]),
            after("l2", "2026-12-06", 60, &[]),
            after("exam", "2026-12-12", 120, &["l1", "l2"]),
        ]))
        .unwrap();
        assert!(first_day(&p, "exam").unwrap() > last_day(&p, "l2").unwrap().max(last_day(&p, "l1").unwrap()));
    }

    #[test]
    fn pulls_a_late_prerequisite_earlier() {
        // a is due long after b, but b waits on it, so a has to be done well before b's deadline.
        let p = plan(&input(vec![after("a", "2026-12-20", 120, &[]), after("b", "2026-12-04", 120, &["a"])])).unwrap();
        assert!(p.overloaded.is_empty(), "{:?}", p.overloaded);
        assert!(last_day(&p, "a").unwrap() < first_day(&p, "b").unwrap());
        assert!(last_day(&p, "b").unwrap() <= 4);
    }

    #[test]
    fn reports_when_waiting_leaves_no_room() {
        // Both due today: b can't start until a is done, which is today.
        let p = plan(&input(vec![after("a", "2026-11-30", 60, &[]), after("b", "2026-11-30", 60, &["a"])])).unwrap();
        assert_eq!(p.overloaded, vec![Overload { item_id: "b".into(), minutes: 60, reason: Reason::Waiting }]);
        assert_eq!(placed(&p, "a"), 60);
    }

    #[test]
    fn brought_along_ignores_the_wait() {
        let mut b = after("b", "2026-12-10", 60, &["a"]);
        b.unblocked = true;
        let p = plan(&input(vec![after("a", "2026-12-10", 600, &[]), b])).unwrap();
        assert!(first_day(&p, "b").unwrap() <= last_day(&p, "a").unwrap(), "b is planned alongside a, not after it");
        // the same plan without bringing it along waits for a to finish
        let waits = plan(&input(vec![after("a", "2026-12-10", 600, &[]), after("b", "2026-12-10", 60, &["a"])])).unwrap();
        assert!(first_day(&waits, "b").is_none_or(|d| d > last_day(&waits, "a").unwrap()));
    }

    #[test]
    fn skipped_days_stay_empty_for_that_item_only() {
        let mut inp = input(vec![after("a", "2026-12-03", 120, &[]), after("b", "2026-12-03", 120, &[])]);
        inp.skips.push(Skip { item_id: "a".into(), date: "2026-12-01".into() });
        let p = plan(&inp).unwrap();
        assert!(!p.days[1].chunks.iter().any(|c| c.item_id == "a"));
        assert_eq!(placed(&p, "a"), 120, "the skipped time moves to other days");
        assert!(p.days[1].chunks.iter().any(|c| c.item_id == "b"));
    }

    #[test]
    fn loops_are_reported_and_still_planned() {
        let p = plan(&input(vec![
            after("a", "2026-12-04", 60, &["b"]),
            after("b", "2026-12-04", 60, &["a"]),
            after("c", "2026-12-04", 60, &["a"]), // waits on the loop but isn't in it
        ]))
        .unwrap();
        assert_eq!(p.cyclic, vec!["a".to_string(), "b".to_string()]);
        assert!(p.overloaded.is_empty());
        assert_eq!(placed(&p, "a") + placed(&p, "b") + placed(&p, "c"), 180);
    }

    #[test]
    fn dependencies_on_finished_items_are_ignored() {
        let p = plan(&input(vec![after("b", "2026-12-04", 60, &["gone"])])).unwrap();
        assert!(p.overloaded.is_empty() && placed(&p, "b") == 60);
    }

    #[test]
    fn a_far_future_deadline_does_not_blow_up_the_plan() {
        // One mistyped year used to make a 26,000-day plan (1.5 MB of JSON, ~50 ms) on every change.
        let mut inp = input(vec![
            item("typo", "2099-10-14", 600, 3, false),
            item("exam", "2210-01-01", 300, 3, true),
            item("normal", "2026-12-04", 120, 2, false),
        ]);
        inp.pins.push(Pin { item_id: "typo".into(), date: "2099-10-14".into(), minutes: 60 });
        let p = plan(&inp).unwrap();
        assert!(p.days.len() <= MAX_DAYS as usize, "the plan is bounded, got {} days", p.days.len());
        // the far items are planned at the edge of the window, not dropped or reported as not fitting
        assert!(p.overloaded.is_empty(), "{:?}", p.overloaded);
        assert_eq!(placed(&p, "typo"), 600, "a pin past the window is ignored, so all of it is planned");
        assert_eq!(placed(&p, "exam"), 300);
        // and the ordinary item is unaffected
        assert!(last_day(&p, "normal").unwrap() <= 4);
    }

    /// The plan as the sessions a later plan is told to keep.
    fn as_prev(p: &Plan) -> Vec<Prev> {
        p.days
            .iter()
            .flat_map(|d| d.chunks.iter().filter(|c| !c.pinned).map(|c| Prev { item_id: c.item_id.clone(), date: d.date.clone(), minutes: c.minutes }))
            .collect()
    }

    fn days_of(p: &Plan, id: &str) -> Vec<(usize, u32)> {
        p.days.iter().enumerate().filter_map(|(i, d)| d.chunks.iter().find(|c| c.item_id == id).map(|c| (i, c.minutes))).collect()
    }

    fn busy() -> Vec<Item> {
        vec![
            item("exam", "2026-12-10", 600, 5, true),
            item("hw", "2026-12-04", 240, 2, false),
            item("read", "2026-12-02", 90, 1, false),
            item("proj", "2026-12-20", 900, 4, false),
        ]
    }

    #[test]
    fn telling_it_the_plan_it_just_made_changes_nothing() {
        let mut inp = input(busy());
        let first = plan(&inp).unwrap();
        inp.prev = as_prev(&first);
        assert_eq!(plan(&inp).unwrap(), first);
        // also with waits and a skipped day in the mix
        let mut inp = input(vec![after("a", "2026-12-04", 120, &[]), after("b", "2026-12-10", 240, &["a"]), after("c", "2026-12-08", 200, &[])]);
        inp.skips.push(Skip { item_id: "c".into(), date: "2026-12-01".into() });
        let first = plan(&inp).unwrap();
        inp.prev = as_prev(&first);
        assert_eq!(plan(&inp).unwrap(), first);
    }

    #[test]
    fn pinning_one_session_leaves_the_other_items_where_they_were() {
        let mut inp = input(busy());
        let before = plan(&inp).unwrap();
        // move 30 minutes of hw from its first day to the last day before it is due, as a drag does
        let from = first_day(&before, "hw").unwrap();
        let mut prev = as_prev(&before);
        let at = prev.iter().position(|p| p.item_id == "hw" && p.date == before.days[from].date).unwrap();
        prev[at].minutes -= 30;
        inp.pins.push(Pin { item_id: "hw".into(), date: "2026-12-04".into(), minutes: 30 });
        let loose = plan(&inp).unwrap();
        inp.prev = prev;
        let kept = plan(&inp).unwrap();
        for id in ["exam", "read", "proj"] {
            assert_eq!(days_of(&kept, id), days_of(&before, id), "{id} stays where it was");
        }
        assert_eq!(placed(&kept, "hw"), 240);
        assert!(kept.days[4].chunks.contains(&Chunk { item_id: "hw".into(), minutes: 30, pinned: true }));
        // without the hint the same change shuffles at least one other item, which is what this prevents
        assert!(["exam", "read", "proj"].iter().any(|id| days_of(&loose, id) != days_of(&before, id)), "the change used to ripple");
    }

    #[test]
    fn it_still_moves_what_has_to_move() {
        let mut inp = input(vec![item("b", "2026-12-03", 120, 3, false), item("x", "2026-12-20", 120, 1, false)]);
        let before = plan(&inp).unwrap();
        assert!(days_of(&before, "b").iter().any(|d| d.0 == 0), "b has a session today");
        // x gets pinned for the whole of today, so b's session today has no room left
        let mut prev = as_prev(&before);
        prev.retain(|p| p.item_id == "b");
        inp.prev = prev;
        inp.pins.push(Pin { item_id: "x".into(), date: "2026-11-30".into(), minutes: 120 });
        let after_pin = plan(&inp).unwrap();
        assert!(days_of(&after_pin, "b").iter().all(|d| d.0 != 0), "today is full, so b moves off it");
        assert_eq!(placed(&after_pin, "b"), 120, "and all of its time is still placed");
        assert!(after_pin.overloaded.is_empty());
    }

    #[test]
    fn old_days_past_the_deadline_or_before_what_it_waits_on_are_dropped() {
        let mut inp = input(vec![after("a", "2026-12-04", 120, &[]), after("b", "2026-12-10", 120, &[])]);
        inp.prev = vec![
            Prev { item_id: "a".into(), date: "2026-12-09".into(), minutes: 60 }, // after a is due
            Prev { item_id: "b".into(), date: "2026-11-20".into(), minutes: 60 }, // in the past
            Prev { item_id: "gone".into(), date: "2026-12-01".into(), minutes: 60 }, // no longer in the plan
        ];
        let p = plan(&inp).unwrap();
        assert!(last_day(&p, "a").unwrap() <= 4);
        assert_eq!((placed(&p, "a"), placed(&p, "b")), (120, 120));
        let mut dep = input(vec![after("a", "2026-12-04", 120, &[]), after("b", "2026-12-10", 60, &["a"])]);
        dep.prev = vec![Prev { item_id: "b".into(), date: "2026-11-30".into(), minutes: 60 }]; // before a is done
        let p = plan(&dep).unwrap();
        assert!(first_day(&p, "b").unwrap() > last_day(&p, "a").unwrap());
    }

    /// A busy term: 500 items due over 90 days, every fifth waiting on the one before. A bound on the
    /// cost of one plan, since the app replans on every change. Timing is only meaningful in release
    /// (`cargo test --release budget_`); a debug build just checks that the plan is sane.
    #[test]
    fn budget_a_busy_term_plans_within_the_time_limit() {
        let today = parse_date("2026-11-30").unwrap();
        let items: Vec<Item> = (0..500)
            .map(|i| {
                let due = fmt_date(today + 1 + (i as i64 * 7) % 90);
                let mut it = item(&format!("i{i}"), &due, 60 + (i as u32 % 5) * 30, 1 + (i % 5) as u8, false);
                if i % 5 == 4 {
                    it.deps = vec![format!("i{}", i - 1)];
                }
                it
            })
            .collect();
        let inp = input(items);
        let start = std::time::Instant::now();
        let p = plan(&inp).unwrap();
        let took = start.elapsed();
        assert!(!p.days.is_empty() && p.days.len() <= MAX_DAYS as usize);
        #[cfg(not(debug_assertions))]
        assert!(took.as_millis() < BUDGET_MS, "planning 500 items took {took:?}, over the {BUDGET_MS} ms budget");
        println!("budget: {took:?}");
    }
}
