import type { Kind } from '../engine/index.js';
import { m } from '../paraglide/messages.js';
import { record, redo, undo } from './history.js';

/**
 * UI state shared across screens.
 * - adding: the item sheet opens empty (sidebar, top bar, "N", empty states).
 * - editing: the item sheet opens on this item (click a title anywhere).
 * - keys: the list of keyboard shortcuts is open.
 * - search: the app-wide search (Ctrl+K) is open.
 * - focusCommit: the commit bar should take the keyboard as soon as it is on screen.
 * - layoutEdit: the Today page is being rearranged (cards drag, resize, remove).
 * - settingsAt: the Settings group (a `set-…` card id) at the top of the page, for the sidebar to light.
 * - intro: charts grow in on the first screen of a session only; after that pages paint at rest.
 * - notice: a short message with an optional undo (or redo), shown by the app shell. A confirmation by default,
 *   or a warning (tone "error") for something that was refused.
 * - now: the clock, ticking each second while the study timer runs.
 * - prefill: what the commit bar already understood, for the sheet when it opens empty.
 * - head: the project (a sub-project, maybe) new commits default to, like git's HEAD. Kept per device.
 * - label: the label form, open on a label (id) or on a new one; `oncreated` gets the new label's id.
 * - project: the project form, open on a project (id) or a new one (maybe inside `parent`, with a `code` typed); `oncreated` gets the new id.
 * - confirm: a question before something drastic (a delete): what it is, what else it takes, and what runs on yes.
 */
export const ui = $state<{
	adding: boolean;
	prefill?: { title: string; minutes?: number; due?: string; projectId?: string; kind?: Kind } | null;
	editing: string | null;
	keys: boolean;
	search: boolean;
	focusCommit: boolean;
	layoutEdit: boolean;
	settingsAt: string;
	intro: boolean;
	notice: { text: string; undo?: () => void; redo?: () => void; tone?: 'error' } | null;
	now: number;
	head: { project: string | null };
	label: { id?: string; oncreated?: (id: string) => void } | null;
	project: { id?: string; parent?: string | null; code?: string; oncreated?: (id: string) => void } | null;
	confirm?: { title: string; body: string[]; ok: string; run: () => void } | null;
}>({ adding: false, editing: null, keys: false, search: false, focusCommit: false, layoutEdit: false, settingsAt: '', intro: true, notice: null, now: Date.now(), head: readHead(), label: null, project: null });

function readHead(): { project: string | null } {
	try {
		const h = JSON.parse(localStorage.getItem('head') ?? '');
		const project = h.project ?? h.course; // saved while projects were called courses
		return { project: typeof project === 'string' ? project : null };
	} catch {
		return { project: null }; // no storage, or nothing saved yet
	}
}
/** Point HEAD at a project. */
export function setHead(project: string | null) {
	ui.head = { project };
	try {
		localStorage.setItem('head', JSON.stringify(ui.head));
	} catch {
		// private window: HEAD just doesn't survive a reload
	}
}

let noticeTimer: ReturnType<typeof setTimeout> | undefined;
/** Show a confirmation for a few seconds (replacing any current notice). */
export function notify(text: string, undo?: () => void, tone?: 'error', redo?: () => void) {
	ui.notice = { text, undo, redo, tone };
	clearTimeout(noticeTimer);
	noticeTimer = setTimeout(() => (ui.notice = null), 6000);
}

/** Tell the person something was refused. Unlike notify it reads as a problem: alert icon and colour, announced as an alert. */
export function warn(text: string) {
	notify(text, undefined, 'error');
}

/**
 * Something the person did that can be taken back: it's remembered for Ctrl+Z / Ctrl+Y, and the
 * toast offers Undo for it. `text` is what the toast says, and what is reported when it's undone.
 */
export function act(text: string, step: { undo: () => unknown; redo: () => unknown }) {
	record({ label: text, ...step });
	notify(text, undoLast);
}

/** Ctrl+Z, or the toast's Undo. */
export function undoLast() {
	const step = undo();
	if (!step) return notify(m.undo_nothing());
	notify(m.undo_done({ label: step.label }), undefined, undefined, redoLast);
}

/** Ctrl+Y / Ctrl+Shift+Z, or the toast's Redo. */
export function redoLast() {
	const step = redo();
	if (!step) return notify(m.redo_nothing());
	notify(m.redo_done({ label: step.label }), undoLast);
}
