// When a tooltip is open (WCAG 2.2 SC 1.4.13). It is open while the pointer is on the trigger or on the tip, while the
// trigger has focus, or after a tap, and it never closes on a timer. Esc dismisses it without moving anything. Only one
// is open at a time. The component feeds it events; this file holds the rules so they can be tested without a DOM.

/** How long the pointer may be on neither the trigger nor the tip before it closes: time to cross the gap between them. */
export const GRACE_MS = 120;

type Tip = { escape: () => boolean; close: () => void };
const shown = new Set<Tip>();

/** Close the open tooltip, if any. True when one was open, so the caller knows Esc was spent on it. */
export function dismissTip(): boolean {
	const any = shown.size > 0;
	for (const t of [...shown]) t.close();
	return any;
}

export function createTip(set: (open: boolean) => void, grace = GRACE_MS) {
	let onTrigger = false;
	let onTip = false;
	let focused = false;
	let pinned = false;
	let dismissed = false;
	let open = false;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const self: Tip = {
		escape() {
			if (!open) return false;
			dismissed = true;
			pinned = false;
			update();
			return true;
		},
		close() {
			onTrigger = onTip = focused = pinned = false;
			dismissed = false;
			update();
		}
	};

	function update() {
		clearTimeout(timer);
		const want = !dismissed && (onTrigger || onTip || focused || pinned);
		if (want === open) return;
		open = want;
		if (open) {
			for (const t of [...shown]) t.close();
			shown.add(self);
		} else shown.delete(self);
		set(open);
	}
	// Leaving does not close at once: the pointer may be on its way to the tip.
	const later = () => {
		clearTimeout(timer);
		timer = setTimeout(update, grace);
	};
	// Coming back (pointer or focus) is a new visit, so an Esc no longer applies.
	const visit = () => (dismissed = false);

	return {
		enterTrigger() {
			visit();
			onTrigger = true;
			update();
		},
		leaveTrigger() {
			onTrigger = false;
			later();
		},
		enterTip() {
			onTip = true;
			update();
		},
		leaveTip() {
			onTip = false;
			later();
		},
		focus() {
			visit();
			focused = true;
			update();
		},
		blur() {
			focused = false;
			later();
		},
		/** Touch: a tap shows it and pins it; another tap on the trigger hides it. */
		tap() {
			visit();
			pinned = !pinned;
			update();
		},
		/** A tap or click anywhere else. */
		outside() {
			pinned = false;
			update();
		},
		/** The trigger is gone: release it. */
		close: self.close,
		escape: self.escape
	};
}

/**
 * Esc on a keydown: if a tooltip is open it takes the key (and nothing else sees it), so Esc dismisses the tip
 * without also closing a panel or dialog behind it. True when it did.
 */
export function escapeTip(e: KeyboardEvent): boolean {
	if (e.key !== 'Escape' || !dismissTip()) return false;
	e.preventDefault();
	e.stopPropagation();
	return true;
}

/** What a `<Tooltip>` shows. A getter, so the host reads the trigger's current props while it is open. */
export type TipContent = {
	text?: string;
	shortcut?: string;
	tip?: import('svelte').Snippet;
	compact?: boolean;
	/** Cell mode: a selector for the cells inside; each carries its text in `data-tip`. */
	cells?: string;
};

/** Every `<Tooltip>` wrapper on the page and its content. `TipHost.svelte` looks a trigger up here. */
export const tips = new WeakMap<Element, () => TipContent>();

/** Attachment for a `<Tooltip>` wrapper (which carries `data-tipped` in its markup): register it with the host. */
export const tipped = (get: () => TipContent) => (node: HTMLElement) => {
	tips.set(node, get);
	return () => tips.delete(node);
};
