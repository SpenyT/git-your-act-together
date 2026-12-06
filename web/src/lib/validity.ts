// The browser's own "Please fill out this field" bubble speaks the browser's language and looks like nothing else
// here. This replaces it with a message in the app's language, drawn like the rest of the app. The forms still
// use plain required / min / max / type. Chrome also shows an invalid field's message as a hover tooltip, except on a
// form marked novalidate: so every form is marked novalidate as the pointer or focus reaches it, and the check the
// browser would have done at submit is done here, with the same constraints.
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
	// the same drawn "alert" as Icon.svelte, so the colour is never the only sign of a problem
	bubble.innerHTML =
		'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4L21 19.5H3z" /><path d="M12 10v4" /><circle cx="12" cy="16.8" r="0.4" fill="currentColor" /></svg><span></span>';
	const words = bubble.querySelector('span')!;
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
		words.textContent = problemText(field);
		was = [el.getAttribute('aria-invalid'), el.getAttribute('aria-describedby')];
		el.setAttribute('aria-invalid', 'true');
		el.setAttribute('aria-describedby', [was[1], bubble.id].filter(Boolean).join(' '));
		el.focus({ preventScroll: true });
		el.scrollIntoView({ block: 'center', behavior: 'instant' });
		const r = el.getBoundingClientRect();
		bubble.showPopover();
		const left = Math.max(8, Math.min(r.left, innerWidth - bubble.offsetWidth - 8));
		bubble.style.left = `${left}px`;
		bubble.style.top = `${r.bottom + 10}px`;
		bubble.style.setProperty('--nx', `${Math.max(12, Math.min(r.left + 16 - left, bubble.offsetWidth - 20))}px`); // the notch points at the field
	};
	// A form that writes `novalidate` itself (the login form, with its own message under the field) is left alone.
	const ours = new WeakSet<HTMLFormElement>();
	const arm = (e: Event) => {
		const form = e.target instanceof Element ? e.target.closest('form') : null;
		if (!form || (form.noValidate && !ours.has(form))) return;
		ours.add(form);
		form.noValidate = true;
	};
	// the submit the browser would have refused: check it ourselves (checkValidity fires `invalid` on each bad field)
	const onSubmit = (e: SubmitEvent) => {
		const form = e.target;
		if (!(form instanceof HTMLFormElement) || (form.noValidate && !ours.has(form))) return;
		if (e.submitter?.hasAttribute('formnovalidate') || form.checkValidity()) return;
		e.preventDefault();
		e.stopImmediatePropagation();
	};
	const onEdit = (e: Event) => e.target === field && hide();
	const onKey = (e: KeyboardEvent) => e.key === 'Escape' && field && hide();

	document.addEventListener('invalid', onInvalid, true);
	document.addEventListener('pointerover', arm, true);
	document.addEventListener('focusin', arm, true);
	document.addEventListener('submit', onSubmit, true);
	document.addEventListener('input', onEdit, true);
	document.addEventListener('focusout', onEdit, true);
	document.addEventListener('keydown', onKey, true);
	return () => {
		document.removeEventListener('invalid', onInvalid, true);
		document.removeEventListener('pointerover', arm, true);
		document.removeEventListener('focusin', arm, true);
		document.removeEventListener('submit', onSubmit, true);
		document.removeEventListener('input', onEdit, true);
		document.removeEventListener('focusout', onEdit, true);
		document.removeEventListener('keydown', onKey, true);
		hide();
		bubble.remove();
	};
}
