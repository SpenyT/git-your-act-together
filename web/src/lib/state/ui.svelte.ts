/**
 * UI state shared across screens.
 * - adding: the item sheet opens empty (sidebar, top bar, "N", empty states).
 * - editing: the item sheet opens on this item (click a title anywhere).
 * - intro: charts grow in on the first screen of a session only; after that pages paint at rest.
 * - notice: a short confirmation with an optional undo, shown by the app shell.
 * - now: the clock, ticking each second while the study timer runs.
 */
export const ui = $state<{
	adding: boolean;
	editing: string | null;
	intro: boolean;
	notice: { text: string; undo?: () => void } | null;
	now: number;
}>({ adding: false, editing: null, intro: true, notice: null, now: Date.now() });

let noticeTimer: ReturnType<typeof setTimeout> | undefined;
/** Show a notice for a few seconds (replacing any current one). */
export function notify(text: string, undo?: () => void) {
	ui.notice = { text, undo };
	clearTimeout(noticeTimer);
	noticeTimer = setTimeout(() => (ui.notice = null), 6000);
}
