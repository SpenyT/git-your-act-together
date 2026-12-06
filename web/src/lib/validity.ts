// The browser's own "Please fill out this field" bubble speaks the browser's language and looks like nothing else
// here. This replaces it with a message in the app's language, drawn like the rest of the app. The forms still
// use plain required / min / max / type: the browser keeps blocking the submit and we only change what is said.
import { m } from './paraglide/messages.js';
import { mediumDay } from './date.js';

/** The part of an input the message depends on (a real input satisfies it). */
export interface Checked {
	type: string;
	min: string;
	max: string;
	step: string;
	validity: Partial<Record<keyof ValidityState, boolean>>;
}

/** What is wrong with this field, in the app's language. */
export function problemText(el: Checked): string {
	const v = el.validity;
	const date = el.type === 'date';
	const shown = (s: string) => (date ? mediumDay(s) : s);
	if (v.valueMissing) return m.invalid_missing();
	if (v.typeMismatch) return el.type === 'email' ? m.invalid_email() : m.invalid_url();
	if (v.rangeUnderflow) return (date ? m.invalid_date_min : m.invalid_min)({ min: shown(el.min) });
	if (v.rangeOverflow) return (date ? m.invalid_date_max : m.invalid_max)({ max: shown(el.max) });
	if (v.stepMismatch) return m.invalid_step({ step: el.step });
	return m.invalid_bad();
}

/**
 * Draws the message under the first invalid field, as the browser's bubble would, and moves focus there.
 * Call once, in the browser. Returns the way to undo it.
 */
export function showProblemsInOurOwnWords(): () => void {
	const bubble = document.createElement('div');
	bubble.className = 'field-problem';
	bubble.id = 'field-problem';
	bubble.role = 'alert';
	bubble.popover = 'manual';
	document.body.append(bubble);

	let field: HTMLInputElement | undefined;
	let was: [string | null, string | null] = [null, null]; // the field's own aria-invalid and aria-describedby
	let first = true;
	const restore = (name: string, value: string | null) => (value === null ? field?.removeAttribute(name) : field?.setAttribute(name, value));
	const hide = () => {
		if (bubble.matches(':popover-open')) bubble.hidePopover();
		restore('aria-invalid', was[0]);
		restore('aria-describedby', was[1]);
		field = undefined;
	};

	// `invalid` fires for every bad field of a submit, in page order, and does not bubble: catch it on the way down.
	const onInvalid = (e: Event) => {
		const el = e.target;
		if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return;
		e.preventDefault(); // this is what keeps the browser's own bubble away
		if (!first) return;
		first = false;
		queueMicrotask(() => (first = true));
		hide();
		field = el as HTMLInputElement;
		bubble.textContent = problemText(field);
		was = [el.getAttribute('aria-invalid'), el.getAttribute('aria-describedby')];
		el.setAttribute('aria-invalid', 'true');
		el.setAttribute('aria-describedby', [was[1], bubble.id].filter(Boolean).join(' '));
		el.focus({ preventScroll: true });
		el.scrollIntoView({ block: 'center', behavior: 'instant' });
		const r = el.getBoundingClientRect();
		bubble.showPopover();
		const w = bubble.offsetWidth;
		bubble.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
		bubble.style.top = `${r.bottom + 6}px`;
	};
	const onEdit = (e: Event) => e.target === field && hide();
	const onKey = (e: KeyboardEvent) => e.key === 'Escape' && field && hide();

	document.addEventListener('invalid', onInvalid, true);
	document.addEventListener('input', onEdit, true);
	document.addEventListener('focusout', onEdit, true);
	document.addEventListener('keydown', onKey, true);
	return () => {
		document.removeEventListener('invalid', onInvalid, true);
		document.removeEventListener('input', onEdit, true);
		document.removeEventListener('focusout', onEdit, true);
		document.removeEventListener('keydown', onKey, true);
		hide();
		bubble.remove();
	};
}
