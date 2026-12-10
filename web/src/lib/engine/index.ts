// Typed wrapper over the Rust/WASM engine (built by `npm run build:wasm` into ./pkg).
import init, { validate_import, sha1 as wasmSha1, derive_key, CommitContext, Workspace } from './pkg/engine.js';

/** The built-in labels every workspace has (labels.key). Only exam changes the plan. */
export const BUILTIN = ['exam', 'assignment', 'reading', 'deliverable', 'other'] as const;
export type Kind = (typeof BUILTIN)[number];

/** The shape of the work, as the engine reads it (engine/src/workspace.rs). */
export interface Snapshot {
	projects: { id: string; parent_id: string | null }[];
	items: {
		id: string;
		project_id: string | null;
		parent_id: string | null;
		/** Local "YYYY-MM-DD"; null for a backlog item, which is never planned. */
		due: string | null;
		est: number;
		/** Minutes logged on the item itself. */
		logged: number;
		done: boolean;
		difficulty: number;
		unblocked: boolean;
	}[];
	/** [item, waits on] */
	deps: [string, string][];
	/** `key`: a built-in label ("exam" …); null for the user's own. */
	labels: { id: string; key: string | null }[];
	/** Which label is on which item or project; `cascade`: it applies to everything inside too. */
	labelled: { owner: string; label: string; cascade: boolean }[];
	/** Items and projects archived themselves; everything inside them is archived too. */
	archived?: string[];
}

/** Why a change to the shape is refused (a message key: `rule_<code>`). */
export const RULES = ['self_ref', 'tree_cycle', 'too_deep', 'own_tree', 'dep_cycle', 'unknown'] as const;
export type Rule = (typeof RULES)[number];

/** Minutes for an item with everything inside it, or a project with everything in it; each counted once. */
export interface Load {
	est: number;
	logged: number;
	remaining: number;
	/** Leaves still to do: not done, with time left. */
	open: number;
}

export interface Rollup {
	/** `labels`: every label that applies (its own, then those reaching down from parents and projects). */
	items: Record<string, Load & { depth: number; exam: boolean; labels: string[]; root_project: string | null }>;
	projects: Record<string, Load>;
	project_labels: Record<string, string[]>;
	/** Every archived item and project: archived itself or inside something archived. */
	archived: string[];
}

/** The planner's days. The workspace fills in the items. */
export interface PlanInput {
	/** Local "YYYY-MM-DD" */
	today: string;
	/** Minutes available per weekday, index 0 = Sunday */
	weekly: number[];
	overrides?: Record<string, number>;
	pins?: { item_id: string; date: string; minutes: number }[];
	/** Days an item must not be planned on ("skip for now"). */
	skips?: { item_id: string; date: string }[];
	/** The sessions of the plan before this change: what the change doesn't touch stays on its old days. */
	prev?: { item_id: string; date: string; minutes: number }[];
}

export interface Plan {
	days: {
		date: string;
		capacity: number;
		used: number;
		chunks: { item_id: string; minutes: number; pinned: boolean }[];
	}[];
	/** `waiting`: what it waits on finishes too late to leave room; `capacity`: not enough free hours. */
	overloaded: { item_id: string; minutes: number; reason: 'capacity' | 'waiting' }[];
	/** Items that wait on each other in a loop (their waits are ignored). */
	cyclic: string[];
	/** Waits on open work with no due date: the planner can't order around them. */
	unplanned_waits: { item_id: string; waits_on: string }[];
}

export interface ImportSubtask {
	title: string;
	/** Local "YYYY-MM-DDTHH:MM"; the parent's when the reply gave none. */
	due: string;
	est_minutes: number;
	difficulty: number;
	/** What others point at with `after`. */
	ref: string | null;
	/** Refs of items or subtasks this waits for. */
	after: string[];
}

export interface ImportItem {
	kind: Kind;
	title: string;
	due: string;
	/** With subtasks: their total. */
	est_minutes: number;
	difficulty: number;
	notes: string | null;
	/** Lowercase name other items point at. */
	ref: string | null;
	/** A lane of work inside the project. */
	branch: string | null;
	/** Refs of items this waits for (they exist in the same reply). */
	after: string[];
	subtasks: ImportSubtask[];
	/** The ref of one of the student's own items these subtasks go under; kind, title and due are then empty. */
	existing: string | null;
}

/** An item the student already has, as the prompt offered it: the reply may add subtasks to it or wait for it. */
export interface KnownItem {
	ref: string;
	/** Local "YYYY-MM-DDTHH:MM". */
	due: string;
	difficulty: number;
}

/** Something wrong with, or fixed in, a syllabus reply: a code the page turns into a sentence, and its values. */
export interface ImportIssue {
	code: string;
	/** Where it happened (project, item number `n`, `title`, subtask `sub`) and what it got. */
	args: Record<string, string>;
}

export interface ImportResult {
	projects: { code: string; name: string; items: ImportItem[] }[];
	/** Things that stopped an item or piece from being imported. */
	errors: ImportIssue[];
	/** Things that were fixed or dropped on the way, with the rest imported. */
	warnings: ImportIssue[];
}

/** What the commit line knows about the student's data (see engine/src/commit.rs). */
export interface CommitContextInput {
	today: string;
	head: { project: string | null };
	projects: { id: string; code: string; parent_id: string | null }[];
	items: { id: string; title: string; project_id: string; parent_id: string | null; due: string; kind: string; hash: string; done: boolean }[];
	deps: [string, string][];
	/** Lowercase, accent-free words in the app's language and English. */
	names: { weekdays: string[][]; months: string[][]; relative: Record<string, number>; kinds: Record<string, string[]> };
}

export interface CommitDiag {
	level: 'error' | 'warning' | 'hint';
	code: string;
	/** UTF-16 offsets into the typed line. */
	start: number;
	end: number;
	args: Record<string, string>;
}

/** One row of the menu under the commit line. */
export interface CommitSuggestion {
	kind: 'command' | 'option' | 'item' | 'project' | 'kind' | 'date' | 'duration' | 'difficulty';
	/** Replaces start..end of the line; it carries its own trailing space or open quote. */
	insert: string;
	label: string;
	/** The item or project it stands for. */
	id: string | null;
	/** An option's key, a resolved date, a kind's key … */
	value: string | null;
	/** Accepting it asks for a value next, so the menu stays open. */
	reopen: boolean;
}

export interface CommitCompletion {
	/** UTF-16 span of the word being typed. */
	start: number;
	end: number;
	items: CommitSuggestion[];
}

export interface CommitParse {
	action: 'empty' | 'commit' | 'checkout' | 'merge';
	title: string;
	/** Effective values: what was typed, else the default that will be used. */
	minutes: number;
	due: string;
	project_id: string | null;
	/** A project that will be created (its code) when the line names one you don't have. */
	new_project: string | null;
	/** The project the new one goes inside (`@MATH221/labs`, labs new); null: a top-level project. */
	new_project_in: string | null;
	kind: string;
	difficulty: number;
	parent_id: string | null;
	/** Items it waits on (commit) or the source of a merge. */
	after: string[];
	/** merge: the item that will wait. */
	item_id: string | null;
	/** Which of minutes / due / project / kind / difficulty / parent were typed. */
	explicit: string[];
	/** Where each part was typed (UTF-16 offsets): title, project, minutes, due, kind, difficulty, parent, after. */
	spans: Record<string, [number, number]>;
	diagnostics: CommitDiag[];
}

let ready: Promise<unknown> | undefined;
/** Call once before plan()/validateImport(); safe to call repeatedly. */
export const initEngine = (loadFetch: typeof fetch = fetch) =>
	(ready ??= init({ module_or_path: loadFetch(new URL('./pkg/engine_bg.wasm', import.meta.url)) }));

/**
 * The engine's view of the work: build one per change of the data, then ask it for the plan, the
 * totals, and whether a change keeps the rules. Freed by the garbage collector (built with
 * --weak-refs); call free() to let go of it sooner.
 */
export function workspace(snapshot: Snapshot | string) {
	const ws = new Workspace(typeof snapshot === 'string' ? snapshot : JSON.stringify(snapshot));
	return {
		plan: (input: PlanInput): Plan => JSON.parse(ws.plan(JSON.stringify(input))),
		rollup: (): Rollup => JSON.parse(ws.rollup()),
		/** Why `child` (null: a new item) can't go under `parent`; null if it can. */
		canNest: (child: string | null, parent: string) => (ws.can_nest(child ?? undefined, parent) ?? null) as Rule | null,
		/** Why `waiter` can't wait on `on` (each an item or a project id); null if it can. */
		canWait: (waiter: string, on: string) => (ws.can_wait(waiter, on) ?? null) as Rule | null,
		/** Every item and project `waiter` can't wait on. */
		notWaitable: (waiter: string): Set<string> => new Set(ws.not_waitable(waiter)),
		/** The unfinished items and projects holding `id` back: its own waits, then those of what it sits in. */
		blockers: (id: string): string[] => ws.blockers(id),
		/** `blockers` of every item and project that has any, in one call (ids with none are left out). */
		allBlockers: (): Map<string, string[]> => new Map(JSON.parse(ws.all_blockers())),
		/** The item and everything inside it. */
		subtree: (id: string): string[] => ws.subtree(id),
		/** Why project `child` (null: a new one) can't go inside `parent`; null if it can. */
		canNestProject: (child: string | null, parent: string) => (ws.can_nest_project(child ?? undefined, parent) ?? null) as Rule | null,
		/** The project and every project inside it. */
		projectSubtree: (id: string): string[] => ws.project_subtree(id),
		free: () => ws.free()
	};
}
export type EngineWorkspace = ReturnType<typeof workspace>;
/** A commit-line reader for this data. Call free() when the data changes or the page goes away. */
export function commitContext(input: CommitContextInput) {
	const ctx = new CommitContext(JSON.stringify(input));
	return {
		parse: (text: string): CommitParse => JSON.parse(ctx.parse(text)),
		complete: (text: string, cursor: number): CommitCompletion => JSON.parse(ctx.complete(text, cursor)),
		free: () => ctx.free()
	};
}

/** 40-hex SHA-1, synchronous: commit hashes are made the moment a change is. */
export const sha1 = (text: string): string => wasmSha1(text);
/** A 32-byte key from a passphrase (Argon2id). Slow on purpose: about a second. */
export const deriveKey = (passphrase: string, salt: Uint8Array, m: number, t: number, p: number): Uint8Array => derive_key(passphrase, salt, m, t, p);
export const validateImport = (text: string, known: KnownItem[] = []): ImportResult => JSON.parse(validate_import(text, JSON.stringify(known)));
