import type { Kind } from '../engine/index.js';

/**
 * UI state shared across screens.
 * - adding: the item sheet opens empty (sidebar, top bar, "N", empty states).
 * - editing: the item sheet opens on this item (click a title anywhere).
 * - intro: charts grow in on the first screen of a session only; after that pages paint at rest.
 * - notice: a short message with an optional undo, shown by the app shell. A confirmation by default,
 *   or a warning (tone "error") for something that was refused.
 * - now: the clock, ticking each second while the study timer runs.
 * - prefill: what the commit bar already understood, for the sheet when it opens empty.
 * - head: the course (and branch) new commits default to, like git's HEAD. Kept per device.
 */
export const ui = $state<{
	adding: boolean;
	prefill?: { title: string; minutes?: number; due?: string; courseId?: string; kind?: Kind } | null;
	editing: string | null;
	intro: boolean;
	notice: { text: string; undo?: () => void; tone?: 'error' } | null;
	now: number;
	head: { course: string | null; branch: string | null };
}>({ adding: false, editing: null, intro: true, notice: null, now: Date.now(), head: readHead() });

function readHead(): { course: string | null; branch: string | null } {
	try {
		const h = JSON.parse(localStorage.getItem('head') ?? '');
		return { course: typeof h.course === 'string' ? h.course : null, branch: typeof h.branch === 'string' ? h.branch : null };
	} catch {
		return { course: null, branch: null }; // no storage, or nothing saved yet
	}
}
/** Point HEAD at a course (and branch). */
export function setHead(course: string | null, branch: string | null = null) {
	ui.head = { course, branch };
	try {
		localStorage.setItem('head', JSON.stringify(ui.head));
	} catch {
		// private window: HEAD just doesn't survive a reload
	}
}

let noticeTimer: ReturnType<typeof setTimeout> | undefined;
/** Show a confirmation for a few seconds (replacing any current notice). */
export function notify(text: string, undo?: () => void, tone?: 'error') {
	ui.notice = { text, undo, tone };
	clearTimeout(noticeTimer);
	noticeTimer = setTimeout(() => (ui.notice = null), 6000);
}

/** Tell the person something was refused. Unlike notify it reads as a problem: alert icon and colour, announced as an alert. */
export function warn(text: string) {
	notify(text, undefined, 'error');
}
