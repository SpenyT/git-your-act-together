//! Spreads each item's remaining minutes over the days before it's due,
//! under per-day capacity. Greedy earliest-deadline-first.
// ponytail: greedy EDF, not optimal; swap for min-cost flow if plans feel wrong.

use crate::{fmt_date, parse_date, weekday};
use serde::{Deserialize, Serialize};
use std::cmp::Reverse;
use std::collections::HashMap;

/// Smallest block of work placed on a day (minutes).
const CHUNK: u32 = 30;

#[derive(Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Exam,
    Assignment,
    Reading,
    Project,
    Other,
}

#[derive(Deserialize, Debug)]
pub struct Item {
    pub id: String,
    /// Local due date, "YYYY-MM-DD".
    pub due: String,
    /// est_minutes − logged minutes.
    pub remaining: u32,
    pub difficulty: u8,
    pub kind: Kind,
}

#[derive(Deserialize, Debug)]
pub struct Pin {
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
    pub items: Vec<Item>,
    #[serde(default)]
    pub pins: Vec<Pin>,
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

#[derive(Serialize, Debug, PartialEq)]
pub struct Overload {
    pub item_id: String,
    pub minutes: u32,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Plan {
    /// Every day from today through the last scheduled day, empty ones included.
    pub days: Vec<Day>,
    pub overloaded: Vec<Overload>,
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

pub fn plan(input: &PlanInput) -> Result<Plan, String> {
    let today = date(&input.today)?;

    // Future pins, as (day offset, pin). Past pins are history; logs cover them.
    let mut pins = Vec::new();
    let mut pinned_minutes: HashMap<&str, u32> = HashMap::new();
    for p in &input.pins {
        let d = date(&p.date)? - today;
        if d >= 0 {
            *pinned_minutes.entry(&p.item_id).or_default() += p.minutes;
            pins.push((d, p));
        }
    }

    // (item, last allowed day offset, minutes left to place)
    let mut jobs = Vec::with_capacity(input.items.len());
    for it in &input.items {
        let due = date(&it.due)? - today;
        // Exams: study ends the day before. Overdue work lands today.
        let end = (if it.kind == Kind::Exam { due - 1 } else { due }).max(0);
        let left = it.remaining.saturating_sub(pinned_minutes.get(it.id.as_str()).copied().unwrap_or(0));
        jobs.push((it, end, left));
    }
    jobs.sort_by_key(|(it, end, _)| (*end, Reverse(it.difficulty), it.id.clone()));

    let horizon = jobs.iter().map(|j| j.1).chain(pins.iter().map(|p| p.0)).max().unwrap_or(0) + 1;
    let mut days: Vec<Day> = (0..horizon)
        .map(|i| {
            let ds = fmt_date(today + i);
            let capacity = input.overrides.get(&ds).copied().unwrap_or(input.weekly[weekday(today + i)]);
            Day { date: ds, capacity, used: 0, chunks: vec![] }
        })
        .collect();

    // Pins go in as-is, even past capacity: the user asked for it.
    for (d, p) in &pins {
        days[*d as usize].add(&p.item_id, p.minutes, true);
    }

    let mut overloaded = vec![];
    for (it, end, mut left) in jobs {
        let difficulty = it.difficulty.clamp(1, 5) as i64;
        // Harder and bigger items start earlier: 4–12 days, or ≥1 day per hour of work.
        let lead = (2 + 2 * difficulty).max(left.div_ceil(60) as i64);
        let start = (end - lead + 1).max(0);

        // Round-robin one chunk per day. Exams fill from the exam backwards so the
        // leftover lands closest to it; everything else fills front to back.
        let window: Vec<usize> = if it.kind == Kind::Exam {
            (start..=end).rev().map(|d| d as usize).collect()
        } else {
            (start..=end).map(|d| d as usize).collect()
        };
        while left > 0 {
            let mut placed = false;
            for &d in &window {
                let m = CHUNK.min(left);
                if left > 0 && days[d].free() >= m {
                    days[d].add(&it.id, m, false);
                    left -= m;
                    placed = true;
                }
            }
            if !placed {
                break;
            }
        }

        // Window full: spill to earlier days, nearest first.
        for d in (0..start as usize).rev() {
            let m = days[d].free().min(left);
            if left == 0 {
                break;
            }
            if m >= CHUNK.min(left) {
                days[d].add(&it.id, m, false);
                left -= m;
            }
        }

        if left > 0 {
            overloaded.push(Overload { item_id: it.id.clone(), minutes: left });
        }
    }

    Ok(Plan { days, overloaded })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(id: &str, due: &str, remaining: u32, difficulty: u8, kind: Kind) -> Item {
        Item { id: id.into(), due: due.into(), remaining, difficulty, kind }
    }

    fn input(items: Vec<Item>) -> PlanInput {
        PlanInput {
            today: "2026-11-30".into(), // Monday
            weekly: [120; 7],
            overrides: HashMap::new(),
            items,
            pins: vec![],
        }
    }

    fn placed(plan: &Plan, id: &str) -> u32 {
        plan.days.iter().flat_map(|d| &d.chunks).filter(|c| c.item_id == id).map(|c| c.minutes).sum()
    }

    #[test]
    fn respects_capacity_and_deadlines() {
        let inp = input(vec![
            item("exam", "2026-12-10", 600, 5, Kind::Exam),
            item("hw", "2026-12-04", 240, 2, Kind::Assignment),
            item("read", "2026-12-02", 90, 1, Kind::Reading),
            item("proj", "2026-12-20", 900, 4, Kind::Project),
        ]);
        let plan = plan(&inp).unwrap();
        for d in &plan.days {
            assert!(d.used <= d.capacity, "{} over capacity", d.date);
            assert_eq!(d.used, d.chunks.iter().map(|c| c.minutes).sum::<u32>());
        }
        let last_day = |id: &str| plan.days.iter().rposition(|d| d.chunks.iter().any(|c| c.item_id == id)).unwrap();
        assert!(last_day("exam") <= 9, "exam study must end the day before (offset 9)");
        assert!(last_day("hw") <= 4);
        assert!(last_day("read") <= 2);
        for it in &inp.items {
            let over = plan.overloaded.iter().find(|o| o.item_id == it.id).map_or(0, |o| o.minutes);
            assert_eq!(placed(&plan, &it.id) + over, it.remaining, "{} minutes lost", it.id);
        }
    }

    #[test]
    fn reports_overload() {
        let mut inp = input(vec![item("exam", "2026-12-03", 600, 3, Kind::Exam)]);
        inp.weekly = [60; 7];
        let plan = plan(&inp).unwrap();
        // Days available: Nov 30, Dec 1, Dec 2 → 180 minutes.
        assert_eq!(placed(&plan, "exam"), 180);
        assert_eq!(plan.overloaded, vec![Overload { item_id: "exam".into(), minutes: 420 }]);
    }

    #[test]
    fn honors_overrides_and_pins() {
        let mut inp = input(vec![item("hw", "2026-12-05", 300, 3, Kind::Assignment)]);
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
            item("late", "2026-11-20", 60, 2, Kind::Assignment),
            item("b", "2026-12-02", 60, 2, Kind::Other),
            item("a", "2026-12-02", 60, 2, Kind::Other),
        ]);
        let p = plan(&inp).unwrap();
        assert_eq!(p.days[0].chunks[0].item_id, "late");
        assert_eq!(p, plan(&inp).unwrap());
        assert!(plan(&PlanInput { today: "nope".into(), ..input(vec![]) }).is_err());
    }
}
