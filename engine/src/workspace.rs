//! The shape of the work: items inside items, projects inside projects, items and projects
//! waiting on items and projects.
//! This is the one place the rules about that shape live (how deep a tree goes, what may wait on
//! what, what a parent adds up to, which items the planner sees). The web app and the assistant
//! server both ask it, so they can't drift apart.

use crate::schedule::{self, Plan, PlanInput};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

/// Levels in a tree, the top one included (the database holds the same limit: 20261218000000_rules.sql).
pub const MAX_DEPTH: usize = 3;

#[derive(Deserialize)]
pub struct ProjectIn {
    pub id: String,
    #[serde(default)]
    pub parent_id: Option<String>,
}

#[derive(Deserialize)]
pub struct ItemIn {
    pub id: String,
    #[serde(default)]
    pub project_id: Option<String>,
    #[serde(default)]
    pub parent_id: Option<String>,
    /// Local "YYYY-MM-DD". None = a backlog item, which the planner never sees.
    #[serde(default)]
    pub due: Option<String>,
    pub est: u32,
    /// Minutes logged on this item itself.
    #[serde(default)]
    pub logged: u32,
    #[serde(default)]
    pub done: bool,
    #[serde(default = "middling")]
    pub difficulty: u8,
    /// Plan it (and its sub-items) even though what it waits on isn't done.
    #[serde(default)]
    pub unblocked: bool,
}

fn middling() -> u8 {
    3
}

#[derive(Deserialize, Default)]
pub struct Snapshot {
    #[serde(default)]
    pub projects: Vec<ProjectIn>,
    #[serde(default)]
    pub items: Vec<ItemIn>,
    /// (waits, on): each an item or a project id.
    #[serde(default)]
    pub deps: Vec<(String, String)>,
    #[serde(default)]
    pub labels: Vec<LabelIn>,
    /// Which label is on which item or project.
    #[serde(default)]
    pub labelled: Vec<Labelled>,
    /// Items and projects archived themselves. Everything inside them is archived too: out of the
    /// plan, the totals and the waits.
    #[serde(default)]
    pub archived: Vec<String>,
}

/// A label: built in (`key`, such as "exam") or the user's own (no key).
#[derive(Deserialize)]
pub struct LabelIn {
    pub id: String,
    #[serde(default)]
    pub key: Option<String>,
}

/// A label on an item or a project. `cascade`: it also applies to everything inside.
#[derive(Deserialize)]
pub struct Labelled {
    pub owner: String,
    pub label: String,
    #[serde(default = "yes")]
    pub cascade: bool,
}

fn yes() -> bool {
    true
}

/// The one label with behaviour: exam study ends the day before the exam.
pub const EXAM: &str = "exam";

/// Why a change to the shape is refused. The page turns the code into a sentence.
#[derive(Serialize, Debug, PartialEq, Clone, Copy)]
#[serde(rename_all = "snake_case")]
pub enum Rule {
    /// Something can't be its own parent, or wait on itself.
    SelfRef,
    /// The new parent sits inside the thing being moved.
    TreeCycle,
    /// The tree would get more than MAX_DEPTH levels.
    TooDeep,
    /// Nothing waits on what it sits in or what sits in it (its parent, its project, a sub-item).
    OwnTree,
    /// The wait would close a loop.
    DepCycle,
    /// An id that isn't there.
    Unknown,
}

impl Rule {
    pub fn code(self) -> &'static str {
        match self {
            Rule::SelfRef => "self_ref",
            Rule::TreeCycle => "tree_cycle",
            Rule::TooDeep => "too_deep",
            Rule::OwnTree => "own_tree",
            Rule::DepCycle => "dep_cycle",
            Rule::Unknown => "unknown",
        }
    }
}

// ---- The tree --------------------------------------------------------------------------------

/// Nodes with parents, and waits between them. A wait on a node with children means waiting on all
/// of its leaves, and a node's waits hold for everything inside it, so loops are looked for between
/// leaves. A hollow node (a project) is never a leaf: an empty project holds no work.
pub struct Tree {
    ids: Vec<String>,
    index: HashMap<String, usize>,
    parent: Vec<Option<usize>>,
    kids: Vec<Vec<usize>>,
    /// What each node waits on, as written.
    waits: Vec<Vec<usize>>,
    /// What each leaf waits on, in leaves: its own waits and those of everything above it.
    leaf_waits: Vec<Vec<usize>>,
    hollow: Vec<bool>,
}

impl Tree {
    pub fn new<'a>(nodes: impl IntoIterator<Item = (&'a str, Option<&'a str>)>, deps: impl IntoIterator<Item = (&'a str, &'a str)>) -> Self {
        Self::build(nodes.into_iter().map(|(id, p)| (id, p, false)), deps)
    }

    /// Nodes as (id, parent, hollow).
    pub(crate) fn build<'a>(nodes: impl IntoIterator<Item = (&'a str, Option<&'a str>, bool)>, deps: impl IntoIterator<Item = (&'a str, &'a str)>) -> Self {
        let nodes: Vec<_> = nodes.into_iter().collect();
        let index: HashMap<String, usize> = nodes.iter().enumerate().map(|(i, (id, ..))| (id.to_string(), i)).collect();
        let n = nodes.len();
        let mut parent: Vec<Option<usize>> = nodes.iter().map(|(_, p, _)| p.and_then(|p| index.get(p).copied())).collect();
        cut_parent_loops(&mut parent);
        let mut kids = vec![vec![]; n];
        for (i, p) in parent.iter().enumerate() {
            if let Some(p) = *p {
                kids[p].push(i);
            }
        }
        let mut waits = vec![vec![]; n];
        for (a, b) in deps {
            if let (Some(&a), Some(&b)) = (index.get(a), index.get(b))
                && a != b
            {
                waits[a].push(b);
            }
        }
        for w in &mut waits {
            w.sort_unstable();
            w.dedup();
        }
        let hollow = nodes.iter().map(|&(.., h)| h).collect();
        let mut tree = Tree { ids: nodes.iter().map(|(id, ..)| id.to_string()).collect(), index, parent, kids, waits, leaf_waits: vec![], hollow };
        tree.leaf_waits = (0..n).map(|i| if tree.is_leaf(i) { tree.expanded_waits(i) } else { vec![] }).collect();
        tree
    }

    fn expanded_waits(&self, leaf: usize) -> Vec<usize> {
        let mut out: Vec<usize> = self.up(leaf).flat_map(|x| &self.waits[x]).flat_map(|&y| self.leaves(y)).filter(|&m| m != leaf).collect();
        out.sort_unstable();
        out.dedup();
        out
    }

    pub fn idx(&self, id: &str) -> Option<usize> {
        self.index.get(id).copied()
    }

    pub fn id(&self, i: usize) -> &str {
        &self.ids[i]
    }

    pub fn len(&self) -> usize {
        self.ids.len()
    }

    pub fn is_empty(&self) -> bool {
        self.ids.is_empty()
    }

    pub fn parent(&self, i: usize) -> Option<usize> {
        self.parent[i]
    }

    pub fn kids(&self, i: usize) -> &[usize] {
        &self.kids[i]
    }

    /// The node itself, then its parent, and so on to the top.
    pub fn up(&self, i: usize) -> impl Iterator<Item = usize> + '_ {
        std::iter::successors(Some(i), |&x| self.parent[x])
    }

    /// 1 for a node at the top.
    pub fn depth(&self, i: usize) -> usize {
        self.up(i).count()
    }

    /// 1 for a node with no children.
    pub fn height(&self, i: usize) -> usize {
        1 + self.kids[i].iter().map(|&k| self.height(k)).max().unwrap_or(0)
    }

    /// The node and everything inside it.
    pub fn subtree(&self, i: usize) -> Vec<usize> {
        let mut out = vec![];
        let mut stack = vec![i];
        while let Some(x) = stack.pop() {
            out.push(x);
            stack.extend(&self.kids[x]);
        }
        out
    }

    fn is_leaf(&self, i: usize) -> bool {
        self.kids[i].is_empty() && !self.hollow[i]
    }

    pub fn leaves(&self, i: usize) -> Vec<usize> {
        self.subtree(i).into_iter().filter(|&x| self.is_leaf(x)).collect()
    }

    fn contains(&self, outer: usize, inner: usize) -> bool {
        self.up(inner).any(|x| x == outer)
    }

    /// Can `child` (None: something new) go under `parent`?
    pub fn can_nest(&self, child: Option<&str>, parent: &str) -> Result<(), Rule> {
        let p = self.idx(parent).ok_or(Rule::Unknown)?;
        let height = match child.and_then(|c| self.idx(c)) {
            Some(c) if c == p => return Err(Rule::SelfRef),
            Some(c) if self.contains(c, p) => return Err(Rule::TreeCycle),
            Some(c) => self.height(c),
            None => 1,
        };
        if self.depth(p) + height > MAX_DEPTH {
            return Err(Rule::TooDeep);
        }
        Ok(())
    }

    /// Can `item` (an item or a project) wait on `on`?
    pub fn can_wait(&self, item: &str, on: &str) -> Result<(), Rule> {
        let (a, b) = (self.idx(item).ok_or(Rule::Unknown)?, self.idx(on).ok_or(Rule::Unknown)?);
        if a == b {
            return Err(Rule::SelfRef);
        }
        if self.contains(a, b) || self.contains(b, a) {
            return Err(Rule::OwnTree);
        }
        // Everything inside `item` would wait on everything inside `on`: a loop if `on` already
        // (through any chain) waits on something inside `item`.
        let inside: HashSet<usize> = self.leaves(a).into_iter().collect();
        if self.reach(self.leaves(b), |x| &self.leaf_waits[x]).iter().any(|x| inside.contains(x)) {
            return Err(Rule::DepCycle);
        }
        Ok(())
    }

    /// Every node `item` can't wait on, in one pass (for pickers). Agrees with `can_wait`.
    pub fn not_waitable(&self, item: &str) -> Vec<&str> {
        let Some(a) = self.idx(item) else { return vec![] };
        let mut rev = vec![vec![]; self.len()];
        for (x, ws) in self.leaf_waits.iter().enumerate() {
            for &y in ws {
                rev[y].push(x);
            }
        }
        // Leaves that wait, through any chain, on something inside `item`: waiting on one of them closes a loop.
        let behind: HashSet<usize> = self.reach(self.leaves(a), |x| &rev[x]).into_iter().collect();
        (0..self.len())
            .filter(|&b| b == a || self.contains(a, b) || self.contains(b, a) || self.leaves(b).iter().any(|l| behind.contains(l)))
            .map(|b| self.id(b))
            .collect()
    }

    /// Everything reachable from `start` along `next`, `start` included.
    fn reach<'a>(&self, start: Vec<usize>, next: impl Fn(usize) -> &'a Vec<usize>) -> Vec<usize> {
        let mut seen = vec![false; self.len()];
        let mut stack = start;
        let mut out = vec![];
        while let Some(x) = stack.pop() {
            if !std::mem::replace(&mut seen[x], true) {
                out.push(x);
                stack.extend(next(x));
            }
        }
        out
    }
}

/// A loop of parents (bad data the database doesn't refuse yet) would make every walk up endless:
/// cut it where it closes.
fn cut_parent_loops(parent: &mut [Option<usize>]) {
    for i in 0..parent.len() {
        let mut seen = HashSet::from([i]);
        let mut x = i;
        while let Some(p) = parent[x] {
            if !seen.insert(p) {
                parent[x] = None;
                break;
            }
            x = p;
        }
    }
}

// ---- The workspace ---------------------------------------------------------------------------

/// Minutes and counts, for an item with everything inside it, or a project with everything in it.
#[derive(Serialize, Default, Clone, Copy, Debug, PartialEq)]
pub struct Load {
    pub est: u32,
    pub logged: u32,
    pub remaining: u32,
    /// Leaves still to do: not done, with time left (as the planner sees them).
    pub open: u32,
}

impl Load {
    fn add(&mut self, o: Load) {
        self.est += o.est;
        self.logged += o.logged;
        self.remaining += o.remaining;
        self.open += o.open;
    }
}

#[derive(Serialize, Debug)]
pub struct ItemFacts {
    #[serde(flatten)]
    pub load: Load,
    pub depth: usize,
    /// Exam study (an exam label on it or reaching down to it): it ends the day before.
    pub exam: bool,
    /// Every label that applies to it: its own, then those reaching down from its parent items,
    /// then from its project and that project's parents.
    pub labels: Vec<String>,
    /// The top project it sits in.
    pub root_project: Option<String>,
}

#[derive(Serialize)]
pub struct Rollup {
    pub items: HashMap<String, ItemFacts>,
    pub projects: HashMap<String, Load>,
    /// Every label that applies to a project: its own, then those reaching down from its parents.
    pub project_labels: HashMap<String, Vec<String>>,
    /// Every archived item and project: archived itself, or inside something archived.
    pub archived: Vec<String>,
}

/// A wait the planner can't honour: what it waits on has no due date, so it's never planned.
#[derive(Serialize, Debug, PartialEq)]
pub struct Wait {
    pub item_id: String,
    pub waits_on: String,
}

#[derive(Serialize)]
pub struct WorkPlan {
    #[serde(flatten)]
    pub plan: Plan,
    pub unplanned_waits: Vec<Wait>,
}

pub struct Workspace {
    items: Vec<ItemIn>,
    projects: Vec<ProjectIn>,
    deps: Vec<(String, String)>,
    tree: Tree,
    project_tree: Tree,
    /// Items (first, at their indexes in `tree`) and projects in one tree, with the waits: a
    /// top-level item sits in its project.
    graph: Tree,
    /// Effective labels per item and per project (indexes as in the trees).
    item_labels: Vec<Vec<String>>,
    project_labels: Vec<Vec<String>>,
    exam: Vec<bool>,
    /// Per graph node (items first, then projects): archived itself or inside something archived.
    archived: Vec<bool>,
}

impl Workspace {
    pub fn new(s: Snapshot) -> Self {
        let tree = Tree::new(s.items.iter().map(|i| (i.id.as_str(), i.parent_id.as_deref())), std::iter::empty());
        let project_tree = Tree::new(s.projects.iter().map(|p| (p.id.as_str(), p.parent_id.as_deref())), std::iter::empty());
        let graph = Tree::build(
            s.items
                .iter()
                .enumerate()
                .map(|(i, it)| (it.id.as_str(), tree.parent(i).map(|p| tree.id(p)).or(it.project_id.as_deref()), false))
                .chain(s.projects.iter().map(|p| (p.id.as_str(), p.parent_id.as_deref(), true))),
            s.deps.iter().map(|(a, b)| (a.as_str(), b.as_str())),
        );
        let (item_labels, project_labels) = effective_labels(&s, &tree, &project_tree);
        let exam_ids: HashSet<&str> = s.labels.iter().filter(|l| l.key.as_deref() == Some(EXAM)).map(|l| l.id.as_str()).collect();
        let exam = item_labels.iter().map(|ls| ls.iter().any(|l| exam_ids.contains(l.as_str()))).collect();
        let own: HashSet<&str> = s.archived.iter().map(String::as_str).collect();
        let archived = (0..graph.len()).map(|i| graph.up(i).any(|x| own.contains(graph.id(x)))).collect();
        Workspace { items: s.items, projects: s.projects, deps: s.deps, tree, project_tree, graph, item_labels, project_labels, exam, archived }
    }

    /// Items and projects together, for waits.
    pub fn graph(&self) -> &Tree {
        &self.graph
    }

    /// Unfinished work inside graph node `x` (an open item, or a project with one).
    fn open(&self, x: usize) -> bool {
        self.graph.subtree(x).into_iter().any(|m| self.live(m))
    }

    /// Item `m` is still to do: not done, not archived.
    fn live(&self, m: usize) -> bool {
        self.items.get(m).is_some_and(|it| !it.done && !self.archived[m])
    }

    /// What holds `id` back: the unfinished items and projects it waits on, and those that anything
    /// it sits in waits on (its parent items, its project and that project's parents), nearest first.
    pub fn blockers(&self, id: &str) -> Vec<&str> {
        let g = &self.graph;
        let Some(i) = g.idx(id) else { return vec![] };
        let mut out: Vec<usize> = vec![];
        for y in g.up(i).flat_map(|x| &g.waits[x]) {
            if !out.contains(y) && self.open(*y) {
                out.push(*y);
            }
        }
        out.into_iter().map(|y| g.id(y)).collect()
    }

    /// `blockers` of every item and project that has any, in one pass: what has open work is worked out once,
    /// not once per question (pages that show every item's waits ask for all of them).
    pub fn all_blockers(&self) -> Vec<(&str, Vec<&str>)> {
        let g = &self.graph;
        let mut open = vec![false; g.len()];
        for m in 0..self.items.len() {
            if self.live(m) {
                // everything above an open item has open work; stop where a chain was already marked
                for x in g.up(m) {
                    if std::mem::replace(&mut open[x], true) {
                        break;
                    }
                }
            }
        }
        (0..g.len())
            .filter_map(|i| {
                let mut out: Vec<usize> = vec![];
                for y in g.up(i).flat_map(|x| &g.waits[x]) {
                    if !out.contains(y) && open[*y] {
                        out.push(*y);
                    }
                }
                (!out.is_empty()).then(|| (g.id(i), out.into_iter().map(|y| g.id(y)).collect()))
            })
            .collect()
    }

    pub fn tree(&self) -> &Tree {
        &self.tree
    }

    pub fn project_tree(&self) -> &Tree {
        &self.project_tree
    }

    fn exam(&self, i: usize) -> bool {
        self.exam[i]
    }

    /// What the planner places: dated, open, with time left, and nothing dated inside it (an item
    /// with dated sub-items is planned through them).
    fn planned(&self) -> Vec<bool> {
        let mut dated_inside = vec![false; self.items.len()];
        for (i, it) in self.items.iter().enumerate() {
            if let (Some(_), Some(p)) = (&it.due, self.tree.parent(i)) {
                for x in self.tree.up(p) {
                    dated_inside[x] = true;
                }
            }
        }
        self.items.iter().enumerate().map(|(i, it)| it.due.is_some() && self.live(i) && it.est > it.logged && !dated_inside[i]).collect()
    }

    /// The planner's input: `input` (days, hours, pins, skips, the previous plan) with the items
    /// filled in, and pins and skips kept to what is planned.
    pub fn plan_input(&self, mut input: PlanInput) -> (PlanInput, Vec<Wait>) {
        let planned = self.planned();
        let (t, g) = (&self.tree, &self.graph);
        let planned_at = |m: usize| planned.get(m).copied().unwrap_or(false); // projects come after the items
        input.items = (0..self.items.len())
            .filter(|&i| planned[i])
            .map(|i| {
                let it = &self.items[i];
                let mut deps: Vec<&str> = g.up(i).flat_map(|x| &g.waits[x]).flat_map(|&y| g.subtree(y)).filter(|&m| planned_at(m) && m != i).map(|m| g.id(m)).collect();
                deps.sort_unstable();
                deps.dedup();
                schedule::Item {
                    id: it.id.clone(),
                    due: it.due.clone().unwrap_or_default(),
                    remaining: it.est - it.logged,
                    difficulty: it.difficulty,
                    exam: self.exam(i),
                    deps: deps.into_iter().map(String::from).collect(),
                    unblocked: t.up(i).any(|x| self.items[x].unblocked),
                }
            })
            .collect();
        let is_planned = |id: &str| t.idx(id).is_some_and(|i| planned[i]);
        input.pins.retain(|p| is_planned(&p.item_id));
        input.skips.retain(|s| is_planned(&s.item_id));
        (input, self.unplanned_waits(&planned))
    }

    /// Waits on open work that has no due date: the planner can't order around it, so the page warns.
    /// `item_id` is whatever waits, an item or a project.
    fn unplanned_waits(&self, planned: &[bool]) -> Vec<Wait> {
        let g = &self.graph;
        self.deps
            .iter()
            .filter_map(|(a, b)| Some((g.idx(a)?, g.idx(b)?)))
            .filter(|&(a, b)| a != b && self.open(a) && self.open(b))
            .filter(|&(_, b)| {
                let inside: Vec<usize> = g.subtree(b).into_iter().filter(|&m| m < self.items.len()).collect();
                !inside.iter().any(|&m| planned[m]) && inside.iter().any(|&m| self.live(m) && self.items[m].due.is_none())
            })
            .map(|(a, b)| Wait { item_id: g.id(a).into(), waits_on: g.id(b).into() })
            .collect()
    }

    pub fn plan(&self, input: PlanInput) -> Result<WorkPlan, String> {
        let (input, unplanned_waits) = self.plan_input(input);
        Ok(WorkPlan { plan: schedule::plan(&input)?, unplanned_waits })
    }

    /// Totals for every item (with what's inside it) and every project (with its items and
    /// sub-projects), each minute counted once. A parent's estimate is its children's sum; time
    /// logged on a parent itself counts towards it, not towards a child's remaining.
    pub fn rollup(&self) -> Rollup {
        let t = &self.tree;
        let mut loads: Vec<Load> = self
            .items
            .iter()
            .enumerate()
            .map(|(i, it)| match (t.kids(i).is_empty(), it.done) {
                _ if self.archived[i] => Load::default(),
                (true, true) => Load { est: it.est, logged: it.logged, remaining: 0, open: 0 },
                (true, false) => {
                    let remaining = it.est.saturating_sub(it.logged);
                    Load { est: it.est, logged: it.logged, remaining, open: u32::from(remaining > 0) }
                }
                (false, _) => Load { logged: it.logged, ..Load::default() },
            })
            .collect();
        for i in deepest_first(t) {
            if !t.kids(i).is_empty() && self.items[i].done {
                loads[i].remaining = 0;
                loads[i].open = 0;
            }
            if let Some(p) = t.parent(i) {
                let l = loads[i];
                loads[p].add(l);
            }
        }

        let pt = &self.project_tree;
        let mut projects = vec![Load::default(); self.projects.len()];
        for (i, it) in self.items.iter().enumerate() {
            let project = it.project_id.as_deref().and_then(|p| pt.idx(p));
            let parent_project = t.parent(i).and_then(|p| self.items[p].project_id.as_deref()).and_then(|p| pt.idx(p));
            // Counted where its tree starts in this project, so a sub-item isn't counted twice.
            if let Some(p) = project
                && (t.parent(i).is_none() || parent_project != Some(p))
            {
                projects[p].add(loads[i]);
            }
        }
        for p in deepest_first(pt) {
            if let Some(up) = pt.parent(p) {
                let l = projects[p];
                projects[up].add(l);
            }
        }

        let root_project = |it: &ItemIn| it.project_id.as_deref().and_then(|p| pt.idx(p)).map(|p| pt.id(pt.up(p).last().unwrap_or(p)).to_string());
        Rollup {
            items: self
                .items
                .iter()
                .enumerate()
                .map(|(i, it)| (it.id.clone(), ItemFacts { load: loads[i], depth: t.depth(i), exam: self.exam(i), labels: self.item_labels[i].clone(), root_project: root_project(it) }))
                .collect(),
            projects: self.projects.iter().enumerate().map(|(p, pr)| (pr.id.clone(), projects[p])).collect(),
            project_labels: self.projects.iter().enumerate().map(|(p, pr)| (pr.id.clone(), self.project_labels[p].clone())).collect(),
            archived: (0..self.graph.len()).filter(|&i| self.archived[i]).map(|i| self.graph.id(i).to_string()).collect(),
        }
    }
}

/// The labels that apply to every item and project: a node's own labels, then the cascading
/// labels of its parents, nearest first; an item also gets its project's (own and inherited, but
/// only those that cascade). Labels that aren't in `s.labels` are left out.
fn effective_labels(s: &Snapshot, items: &Tree, projects: &Tree) -> (Vec<Vec<String>>, Vec<Vec<String>>) {
    let known: HashSet<&str> = s.labels.iter().map(|l| l.id.as_str()).collect();
    let mut own: HashMap<&str, Vec<(&str, bool)>> = HashMap::new();
    for l in s.labelled.iter().filter(|l| known.contains(l.label.as_str())) {
        own.entry(l.owner.as_str()).or_default().push((l.label.as_str(), l.cascade));
    }
    // a node's own labels, then what cascades from each parent up the tree
    let gather = |t: &Tree, i: usize, out: &mut Vec<String>| {
        for (n, x) in t.up(i).enumerate() {
            for &(l, cascade) in own.get(t.id(x)).into_iter().flatten() {
                if (n == 0 || cascade) && !out.iter().any(|o| o == l) {
                    out.push(l.to_string());
                }
            }
        }
    };
    let project_labels: Vec<Vec<String>> = (0..projects.len())
        .map(|p| {
            let mut out = vec![];
            gather(projects, p, &mut out);
            out
        })
        .collect();
    let item_labels = s
        .items
        .iter()
        .enumerate()
        .map(|(i, it)| {
            let mut out = vec![];
            gather(items, i, &mut out);
            if let Some(p) = it.project_id.as_deref().and_then(|p| projects.idx(p)) {
                for x in projects.up(p) {
                    for &(l, cascade) in own.get(projects.id(x)).into_iter().flatten() {
                        if cascade && !out.iter().any(|o| o == l) {
                            out.push(l.to_string());
                        }
                    }
                }
            }
            out
        })
        .collect();
    (item_labels, project_labels)
}

/// Every node, children before their parents.
fn deepest_first(t: &Tree) -> Vec<usize> {
    let mut order: Vec<usize> = (0..t.len()).collect();
    order.sort_by_key(|&i| std::cmp::Reverse(t.depth(i)));
    order
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::schedule::{Pin, Skip};

    fn item(id: &str) -> ItemIn {
        ItemIn {
            id: id.into(),
            project_id: Some("c".into()),
            parent_id: None,
            due: Some("2026-10-14".into()),
            est: 120,
            logged: 0,
            done: false,
            difficulty: 3,
            unblocked: false,
        }
    }

    fn under(id: &str, parent: &str) -> ItemIn {
        ItemIn { parent_id: Some(parent.into()), ..item(id) }
    }

    fn ws(items: Vec<ItemIn>, deps: &[(&str, &str)]) -> Workspace {
        Workspace::new(Snapshot {
            projects: vec![ProjectIn { id: "c".into(), parent_id: None }],
            items,
            deps: deps.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect(),
            ..Snapshot::default()
        })
    }

    /// The built-in exam label, as label "x".
    fn exam_label() -> LabelIn {
        LabelIn { id: "x".into(), key: Some("exam".into()) }
    }

    /// Items in project "c", with labels put on them: (owner, label, cascade). Label "x" is the exam.
    fn labelled(items: Vec<ItemIn>, on: &[(&str, &str, bool)], deps: &[(&str, &str)]) -> Workspace {
        let mut labels = vec![exam_label()];
        labels.extend(on.iter().filter(|(_, l, _)| *l != "x").map(|(_, l, _)| LabelIn { id: l.to_string(), key: None }));
        Workspace::new(Snapshot {
            projects: vec![ProjectIn { id: "c".into(), parent_id: None }],
            items,
            labels,
            labelled: on.iter().map(|(o, l, c)| Labelled { owner: o.to_string(), label: l.to_string(), cascade: *c }).collect(),
            deps: deps.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect(),
            ..Snapshot::default()
        })
    }

    fn input() -> PlanInput {
        serde_json::from_str(r#"{"today":"2026-10-01","weekly":[120,120,120,120,120,120,120]}"#).unwrap()
    }

    fn planned(w: &Workspace) -> HashMap<String, schedule::Item> {
        w.plan_input(input()).0.items.into_iter().map(|i| (i.id.clone(), i)).collect()
    }

    // -- What the planner sees (ported from plan-input.test.ts) --

    #[test]
    fn remaining_is_estimate_minus_logged_and_finished_items_drop_out() {
        let w = ws(
            vec![
                ItemIn { logged: 60, ..item("a") },
                ItemIn { logged: 120, ..item("fully-logged") },
                ItemIn { est: 30, logged: 90, ..item("over-logged") },
                ItemIn { done: true, ..item("done") },
                ItemIn { due: None, ..item("backlog") },
            ],
            &[],
        );
        let items = w.plan_input(input()).0.items;
        assert_eq!(items.len(), 1);
        assert_eq!((items[0].id.as_str(), items[0].remaining, items[0].exam), ("a", 60, false));
    }

    #[test]
    fn a_parent_is_planned_through_its_sub_items_which_inherit_exam_and_waits() {
        let w = labelled(
            vec![
                ItemIn { est: 180, ..item("midterm") },
                ItemIn { est: 60, ..under("lec1", "midterm") },
                ItemIn { est: 120, ..under("lec2", "midterm") },
                ItemIn { est: 90, ..item("lab") },
                ItemIn { est: 60, ..item("report") },
            ],
            &[("midterm", "x", true)],
            // the midterm waits on the lab; the report waits on the whole midterm
            &[("midterm", "lab"), ("report", "midterm")],
        );
        let by = planned(&w);
        let mut ids: Vec<_> = by.keys().cloned().collect();
        ids.sort();
        assert_eq!(ids, ["lab", "lec1", "lec2", "report"]);
        assert!(by["lec1"].exam && by["lec2"].exam && !by["lab"].exam);
        assert_eq!(by["lec1"].deps, ["lab"]);
        assert_eq!(by["report"].deps, ["lec1", "lec2"]);
        assert!(by["lab"].deps.is_empty());
    }

    #[test]
    fn finished_sub_items_unblocked_parents_and_skips_carry_through() {
        let w = ws(vec![ItemIn { unblocked: true, ..item("p") }, ItemIn { done: true, ..under("s1", "p") }, under("s2", "p")], &[]);
        let mut inp = input();
        inp.skips = vec![Skip { item_id: "s2".into(), date: "2026-10-02".into() }, Skip { item_id: "s1".into(), date: "2026-10-02".into() }];
        inp.pins = vec![Pin { item_id: "s1".into(), date: "2026-10-05".into(), minutes: 60 }, Pin { item_id: "s2".into(), date: "2026-10-05".into(), minutes: 45 }];
        let (out, _) = w.plan_input(inp);
        assert_eq!(out.items.iter().map(|i| (i.id.as_str(), i.unblocked)).collect::<Vec<_>>(), [("s2", true)]);
        assert_eq!(out.skips.iter().map(|s| s.item_id.as_str()).collect::<Vec<_>>(), ["s2"]);
        assert_eq!(out.pins.iter().map(|p| p.item_id.as_str()).collect::<Vec<_>>(), ["s2"]);
    }

    #[test]
    fn a_parent_whose_sub_items_are_all_backlog_is_planned_itself() {
        let w = ws(vec![item("p"), ItemIn { due: None, ..under("s", "p") }], &[]);
        assert_eq!(planned(&w).keys().collect::<Vec<_>>(), ["p"]);
    }

    #[test]
    fn a_wait_on_backlog_work_is_reported_not_dropped_silently() {
        let w = ws(vec![item("a"), ItemIn { due: None, ..item("later") }, ItemIn { due: None, done: true, ..item("gone") }], &[("a", "later"), ("a", "gone")]);
        let (inp, waits) = w.plan_input(input());
        assert!(inp.items[0].deps.is_empty());
        assert_eq!(waits, [Wait { item_id: "a".into(), waits_on: "later".into() }]);
    }

    #[test]
    fn a_wait_on_an_unknown_or_finished_item_counts_as_satisfied() {
        let w = ws(vec![item("a"), ItemIn { done: true, ..item("b") }], &[("a", "b"), ("a", "nowhere")]);
        let (inp, waits) = w.plan_input(input());
        assert!(inp.items[0].deps.is_empty() && waits.is_empty());
    }

    // -- Archive --

    /// Project "top" > "sub"; "a" in top, "b" and its sub-item "b1" in sub. `archived` as written.
    fn archived(ids: &[&str], deps: &[(&str, &str)]) -> Workspace {
        Workspace::new(Snapshot {
            projects: vec![ProjectIn { id: "top".into(), parent_id: None }, ProjectIn { id: "sub".into(), parent_id: Some("top".into()) }],
            items: vec![
                ItemIn { project_id: Some("top".into()), est: 30, ..item("a") },
                ItemIn { project_id: Some("sub".into()), est: 45, ..item("b") },
                ItemIn { project_id: Some("sub".into()), est: 15, ..under("b1", "b") },
            ],
            deps: deps.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect(),
            archived: ids.iter().map(|s| s.to_string()).collect(),
            ..Snapshot::default()
        })
    }

    #[test]
    fn archiving_a_project_takes_everything_inside_out_of_the_plan_and_the_totals() {
        let w = archived(&["sub"], &[]);
        assert_eq!(planned(&w).keys().collect::<Vec<_>>(), ["a"]);
        let r = w.rollup();
        let mut gone = r.archived.clone();
        gone.sort();
        assert_eq!(gone, ["b", "b1", "sub"]);
        assert_eq!((r.projects["top"].est, r.projects["sub"].est), (30, 0));
    }

    #[test]
    fn an_item_archived_on_its_own_stays_archived_when_its_project_is_not() {
        let w = archived(&["b"], &[]);
        let mut gone = w.rollup().archived;
        gone.sort();
        assert_eq!(gone, ["b", "b1"]);
        assert_eq!(planned(&w).keys().collect::<Vec<_>>(), ["a"]);
    }

    #[test]
    fn archived_work_holds_nothing_back() {
        let w = archived(&["sub"], &[("a", "sub"), ("a", "b1")]);
        assert!(w.blockers("a").is_empty());
        assert!(w.all_blockers().is_empty());
        let (inp, waits) = w.plan_input(input());
        assert!(inp.items[0].deps.is_empty() && waits.is_empty());
    }

    // -- Rules --

    #[test]
    fn nesting_is_capped_and_never_loops() {
        // p > s > ss is three levels; q > r is two
        let w = ws(vec![item("p"), under("s", "p"), under("ss", "s"), item("q"), under("r", "q")], &[]);
        let t = w.tree();
        assert_eq!(t.can_nest(None, "p"), Ok(()));
        assert_eq!(t.can_nest(None, "s"), Ok(()));
        assert_eq!(t.can_nest(None, "ss"), Err(Rule::TooDeep), "a fourth level");
        assert_eq!(t.can_nest(Some("p"), "p"), Err(Rule::SelfRef));
        assert_eq!(t.can_nest(Some("p"), "ss"), Err(Rule::TreeCycle));
        // moving a whole subtree: its own height counts
        assert_eq!(t.can_nest(Some("q"), "s"), Err(Rule::TooDeep));
        assert_eq!(t.can_nest(Some("q"), "p"), Ok(()));
        assert_eq!(t.can_nest(Some("r"), "s"), Ok(()));
        assert_eq!(t.can_nest(None, "nowhere"), Err(Rule::Unknown));
    }

    #[test]
    fn a_loop_of_parents_in_the_data_is_cut_rather_than_hanging() {
        let w = ws(vec![under("a", "b"), under("b", "a"), under("c", "c")], &[]);
        assert!(w.tree().depth(0) <= 2 && w.tree().depth(2) == 1);
        let _ = w.rollup();
    }

    #[test]
    fn waits_refuse_self_own_tree_and_loops() {
        let w = ws(vec![item("p"), under("c1", "p"), under("c2", "p"), item("q"), item("x"), item("y")], &[("c1", "q"), ("x", "y")]);
        let t = w.graph();
        assert_eq!(t.can_wait("x", "x"), Err(Rule::SelfRef));
        assert_eq!(t.can_wait("c1", "p"), Err(Rule::OwnTree));
        assert_eq!(t.can_wait("p", "c2"), Err(Rule::OwnTree));
        assert_eq!(t.can_wait("y", "x"), Err(Rule::DepCycle));
        // the loop runs through the tree: c1 waits on q, so q can't wait on the whole of p
        assert_eq!(t.can_wait("q", "p"), Err(Rule::DepCycle));
        assert_eq!(t.can_wait("q", "c2"), Ok(()));
        // fan-in and fan-out are fine
        assert_eq!(t.can_wait("x", "q"), Ok(()));
        assert_eq!(t.can_wait("p", "y"), Ok(()));
    }

    #[test]
    fn not_waitable_agrees_with_can_wait_for_every_pair() {
        let w = ws(
            vec![item("p"), under("c1", "p"), under("c2", "p"), item("q"), under("q1", "q"), item("x"), item("y"), item("z")],
            &[("c1", "q"), ("x", "y"), ("q1", "z"), ("y", "c2")],
        );
        let t = w.graph();
        for a in 0..t.len() {
            let blocked: HashSet<&str> = t.not_waitable(t.id(a)).into_iter().collect();
            for b in 0..t.len() {
                let (a, b) = (t.id(a), t.id(b));
                assert_eq!(blocked.contains(b), t.can_wait(a, b).is_err(), "{a} → {b}");
            }
        }
    }

    /// Projects `top` > `labs`, `top` > `exams`, and `other`; items: `l1` `l2` in labs, `e1` in exams,
    /// `t1` in top, `o1` in other, and an empty project `empty` inside `other`.
    fn projects(deps: &[(&str, &str)], done: &[&str]) -> Workspace {
        let pr = |id: &str, parent: Option<&str>| ProjectIn { id: id.into(), parent_id: parent.map(Into::into) };
        let at = |id: &str, project: &str| ItemIn { project_id: Some(project.into()), done: done.contains(&id), ..item(id) };
        Workspace::new(Snapshot {
            projects: vec![pr("top", None), pr("labs", Some("top")), pr("exams", Some("top")), pr("other", None), pr("empty", Some("other"))],
            items: vec![at("l1", "labs"), at("l2", "labs"), at("e1", "exams"), at("t1", "top"), at("o1", "other")],
            deps: deps.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect(),
            ..Snapshot::default()
        })
    }

    #[test]
    fn a_project_that_waits_holds_back_every_item_inside_it() {
        let by = planned(&projects(&[("top", "o1")], &[]));
        for id in ["l1", "l2", "e1", "t1"] {
            assert_eq!(by[id].deps, ["o1"], "{id}");
        }
        assert!(by["o1"].deps.is_empty());
    }

    #[test]
    fn waiting_on_a_project_waits_on_its_open_work_and_an_empty_one_never_blocks() {
        let w = projects(&[("o1", "labs"), ("o1", "empty")], &["l1"]);
        let (inp, waits) = w.plan_input(input());
        let o1 = inp.items.iter().find(|i| i.id == "o1").unwrap();
        assert_eq!(o1.deps, ["l2"]);
        assert!(waits.is_empty());
        assert_eq!(w.blockers("o1"), ["labs"], "the empty project holds nothing back");
        // once all of it is done, nothing is left to wait for
        assert!(projects(&[("o1", "labs")], &["l1", "l2"]).blockers("o1").is_empty());
    }

    #[test]
    fn an_item_can_wait_on_work_in_two_separate_sub_projects() {
        let w = projects(&[("o1", "l1"), ("o1", "e1")], &[]);
        assert_eq!(planned(&w)["o1"].deps, ["e1", "l1"]);
        assert_eq!(w.graph().can_wait("t1", "labs"), Ok(()), "a sibling's sub-project");
    }

    #[test]
    fn blockers_are_its_own_waits_and_those_of_everything_it_sits_in() {
        let w = projects(&[("labs", "o1"), ("top", "other"), ("l1", "e1")], &[]);
        assert_eq!(w.blockers("l1"), ["e1", "o1", "other"]);
        assert_eq!(w.blockers("t1"), ["other"]);
        assert_eq!(w.blockers("labs"), ["o1", "other"]);
        assert!(w.blockers("nowhere").is_empty());
        // finished work holds nothing back (moved from board.test.ts)
        assert!(projects(&[("t1", "e1"), ("t1", "exams")], &["e1"]).blockers("t1").is_empty());
    }

    #[test]
    fn all_blockers_in_one_pass_match_asking_one_at_a_time() {
        for w in [
            projects(&[("labs", "o1"), ("top", "other"), ("l1", "e1")], &[]),
            projects(&[("t1", "e1"), ("t1", "exams")], &["e1"]),
            projects(&[("o1", "labs"), ("o1", "empty")], &["l1"]),
            projects(&[("o1", "labs")], &["l1", "l2"]),
        ] {
            let all: HashMap<&str, Vec<&str>> = w.all_blockers().into_iter().collect();
            for i in 0..w.graph().len() {
                let id = w.graph().id(i);
                assert_eq!(all.get(id).cloned().unwrap_or_default(), w.blockers(id), "{id}");
            }
        }
    }

    #[test]
    fn project_waits_refuse_containment_and_loops_through_a_project() {
        let w = projects(&[("o1", "labs")], &[]);
        let g = w.graph();
        assert_eq!(g.can_wait("l1", "labs"), Err(Rule::OwnTree), "an item on its own project");
        assert_eq!(g.can_wait("l1", "top"), Err(Rule::OwnTree), "or the project above it");
        assert_eq!(g.can_wait("top", "labs"), Err(Rule::OwnTree), "a project on its sub-project");
        assert_eq!(g.can_wait("top", "e1"), Err(Rule::OwnTree), "a project on an item inside it");
        assert_eq!(g.can_wait("top", "top"), Err(Rule::SelfRef));
        // o1 waits on labs, so nothing in labs may wait on o1 (or on the project holding it)
        assert_eq!(g.can_wait("l2", "o1"), Err(Rule::DepCycle));
        assert_eq!(g.can_wait("labs", "other"), Err(Rule::DepCycle));
        assert_eq!(g.can_wait("top", "o1"), Err(Rule::DepCycle));
        assert_eq!(g.can_wait("e1", "o1"), Ok(()), "exams isn't waited on");
        // an empty project holds no work, so waiting on it closes no loop
        assert_eq!(g.can_wait("empty", "o1"), Ok(()));
        assert_eq!(g.can_wait("e1", "empty"), Ok(()));
    }

    #[test]
    fn not_waitable_agrees_with_can_wait_across_items_and_projects() {
        let w = projects(&[("o1", "labs"), ("exams", "t1"), ("empty", "e1")], &[]);
        let g = w.graph();
        for a in 0..g.len() {
            let blocked: HashSet<&str> = g.not_waitable(g.id(a)).into_iter().collect();
            for b in 0..g.len() {
                let (a, b) = (g.id(a), g.id(b));
                assert_eq!(blocked.contains(b), g.can_wait(a, b).is_err(), "{a} → {b}");
            }
        }
    }

    #[test]
    fn nesting_depth_counts_items_and_projects_apart() {
        // labs is two project levels deep; an item in it can still have two levels of sub-items
        let w = projects(&[], &[]);
        assert_eq!(w.tree().can_nest(None, "l1"), Ok(()));
        assert_eq!(w.project_tree().can_nest(None, "labs"), Ok(()));
        assert_eq!(w.project_tree().can_nest(Some("other"), "labs"), Err(Rule::TooDeep), "other has a sub-project");
    }

    // -- Rollups --

    #[test]
    fn rollup_counts_every_minute_once() {
        let w = ws(
            vec![
                ItemIn { est: 999, logged: 15, ..item("p") }, // stored total is stale; logged on the parent itself
                ItemIn { est: 60, logged: 30, ..under("s1", "p") },
                ItemIn { est: 90, done: true, logged: 90, ..under("s2", "p") },
                ItemIn { est: 30, ..item("solo") },
                ItemIn { est: 20, logged: 50, ..item("over") }, // logged past its estimate: nothing left, not less than nothing
            ],
            &[],
        );
        let r = w.rollup();
        assert_eq!(r.items["p"].load, Load { est: 150, logged: 135, remaining: 30, open: 1 });
        assert_eq!(r.items["over"].load.remaining, 0);
        assert_eq!(r.projects["c"], Load { est: 200, logged: 185, remaining: 60, open: 2 });
        assert_eq!(r.items["s1"].depth, 2);
        assert_eq!(r.items["s1"].root_project.as_deref(), Some("c"));
    }

    #[test]
    fn a_finished_parent_has_nothing_left() {
        let w = ws(vec![ItemIn { done: true, ..item("p") }, under("s", "p")], &[]);
        assert_eq!(w.rollup().items["p"].load.remaining, 0);
    }

    #[test]
    fn sub_projects_add_up_to_their_parent() {
        let w = Workspace::new(Snapshot {
            projects: vec![ProjectIn { id: "top".into(), parent_id: None }, ProjectIn { id: "sub".into(), parent_id: Some("top".into()) }],
            items: vec![ItemIn { project_id: Some("top".into()), est: 30, ..item("a") }, ItemIn { project_id: Some("sub".into()), est: 45, ..item("b") }],
            ..Snapshot::default()
        });
        let r = w.rollup();
        assert_eq!((r.projects["top"].est, r.projects["sub"].est), (75, 45));
        assert_eq!(r.items["b"].root_project.as_deref(), Some("top"));
    }

    #[test]
    fn exam_study_runs_down_the_tree() {
        let w = labelled(vec![item("final"), under("ch1", "final"), item("hw")], &[("final", "x", true)], &[]);
        let r = w.rollup();
        assert!(r.items["ch1"].exam && !r.items["hw"].exam);
    }

    #[test]
    fn a_label_applies_inside_only_when_it_cascades() {
        let w = Workspace::new(Snapshot {
            projects: vec![ProjectIn { id: "top".into(), parent_id: None }, ProjectIn { id: "sub".into(), parent_id: Some("top".into()) }],
            items: vec![ItemIn { project_id: Some("sub".into()), ..item("a") }, ItemIn { project_id: Some("sub".into()), ..under("b", "a") }],
            labels: vec![exam_label(), LabelIn { id: "math".into(), key: None }, LabelIn { id: "here".into(), key: None }, LabelIn { id: "mine".into(), key: None }],
            labelled: vec![
                Labelled { owner: "top".into(), label: "math".into(), cascade: true },
                Labelled { owner: "top".into(), label: "here".into(), cascade: false },
                Labelled { owner: "a".into(), label: "mine".into(), cascade: false },
                Labelled { owner: "a".into(), label: "x".into(), cascade: true },
            ],
            ..Snapshot::default()
        });
        let r = w.rollup();
        // its own first, then what reaches down from its parents, then from its projects
        assert_eq!(r.items["a"].labels, ["mine", "x", "math"]);
        assert_eq!(r.items["b"].labels, ["x", "math"]);
        assert!(r.items["b"].exam);
        assert_eq!(r.project_labels["top"], ["math", "here"]);
        assert_eq!(r.project_labels["sub"], ["math"]);
    }

    #[test]
    fn a_custom_label_is_never_an_exam_and_unknown_labels_are_ignored() {
        let w = Workspace::new(Snapshot {
            items: vec![item("a")],
            labels: vec![LabelIn { id: "c1".into(), key: None }],
            labelled: vec![Labelled { owner: "a".into(), label: "c1".into(), cascade: true }, Labelled { owner: "a".into(), label: "gone".into(), cascade: true }],
            ..Snapshot::default()
        });
        let r = w.rollup();
        assert!(!r.items["a"].exam);
        assert_eq!(r.items["a"].labels, ["c1"]);
    }

    /// A nested term: 100 trees of items in 10 sub-projects, each with sub-items, waiting across
    /// trees (fan-in and fan-out) and sub-projects waiting on the one before. Building the workspace, planning, rolling up and filling a picker all fit the same
    /// 20 ms budget as the planner alone (`cargo test --release budget_`).
    #[test]
    fn budget_a_nested_term_fits_the_time_limit() {
        let mut items = vec![];
        let mut deps = vec![];
        for r in 0..100 {
            let root = format!("r{r}");
            let due = Some(crate::fmt_date(crate::parse_date("2026-10-02").unwrap() + (r * 7) % 90));
            items.push(ItemIn { due: due.clone(), project_id: Some(format!("p{}", r / 10)), ..item(&root) });
            for k in 0..5 {
                let id = format!("r{r}k{k}");
                items.push(ItemIn { est: 30 + 30 * k as u32, due: due.clone(), ..under(&id, &root) });
                if k == 2 && r > 0 {
                    deps.push((id, format!("r{}k1", r - 1))); // fan-out from the tree before
                }
            }
            if r >= 2 {
                deps.push((root.clone(), format!("r{}", r - 1))); // fan-in: two trees before
                deps.push((root, format!("r{}", r - 2)));
            }
        }
        let mut projects = vec![ProjectIn { id: "c".into(), parent_id: None }];
        for k in 0..10 {
            projects.push(ProjectIn { id: format!("p{k}"), parent_id: Some("c".into()) });
            if k > 0 {
                deps.push((format!("p{k}"), format!("r{}k4", 10 * k - 1)));
            }
        }
        let snapshot = Snapshot { projects, items, deps, ..Snapshot::default() };
        let start = std::time::Instant::now();
        let w = Workspace::new(snapshot);
        let p = w.plan(input()).unwrap();
        let r = w.rollup();
        let blocked = w.graph().not_waitable("r50");
        let took = start.elapsed();
        assert!(p.plan.cyclic.is_empty() && r.items.len() == 600 && !blocked.is_empty());
        #[cfg(not(debug_assertions))]
        assert!(took.as_millis() < 20, "a nested term took {took:?}, over the 20 ms budget");
        println!("budget: {took:?}");
    }
}
