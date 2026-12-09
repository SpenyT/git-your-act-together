import { sineInOut } from 'svelte/easing';

/**
 * The sidebar's sub-menus slide open and shut by moving things, not by sizing them: a height can only be worked
 * out on the main thread, so a slide by height froze while a page change ran. Transforms and opacity run on the
 * compositor's thread and keep moving.
 *
 * The layout jumps to where it ends up at once; then every piece is moved back to where it was and glides home
 * (FLIP). A menu opening is revealed from the top by two opposite moves: its box goes up, its content goes down
 * by as much, so the box's bottom edge sweeps down over content that stays put. A menu closing is a picture of the
 * old one (a copy, inert, no room in the layout) swept up the same way, then removed.
 *
 * Every piece shares one clock and one curve, so the links below meet each menu's edge on every frame, and a
 * change in the middle of a slide carries on from where everything is.
 */

const DUR = 280;
const EASE = 'cubic-bezier(0.37, 0, 0.63, 1)'; // sineInOut, as the slide by height had
const LESS = 1; // a menu adds its height less this to the nav: its margin-top (-3px) and one gap of the nav (2px)
const FADE = 0.144; // the old slide faded the menu in over its first 5% of height: 14.4% of the time on this curve

type Sub = {
	h: number;
	a: number;
	b: number;
	ghost: boolean;
	after: Element | null;
	waiting: boolean;
	fresh: boolean;
};
const subs = new Map<HTMLElement, Sub>();
let nav: HTMLElement | null = null;
let ready = false;
let pending = false;
let run = { at: 0, dur: 1, id: 0 };
let moving: Animation[] = [];

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const now = () => Number(document.timeline.currentTime ?? performance.now());
/** How much of a menu shows right now, 0 to 1. */
const shown = (s: Sub) => s.a + (s.b - s.a) * sineInOut(Math.min(1, Math.max(0, (now() - run.at) / run.dur)));

let observer: ResizeObserver | undefined;
const sizes = () =>
	(observer ??= new ResizeObserver((entries) => {
		for (const e of entries) {
			const s = subs.get(e.target as HTMLElement);
			if (!s) continue;
			s.h = e.borderBoxSize[0].blockSize;
			s.waiting = false;
		}
		go();
	}));
// After the update that opened or closed a menu, or (for one opening) once its height is known: that comes after
// the layout and before the paint, so the first frame drawn already has everything in its starting place.
function go() {
	if (pending && ![...subs.values()].some((s) => s.waiting)) play();
}
function schedule() {
	pending = true;
	queueMicrotask(go);
}

/** On the sidebar's `<nav>`: the sub-menus inside it slide. None does on the first render. */
export function subslideNav(node: HTMLElement) {
	nav = node;
	const f = requestAnimationFrame(() => (ready = true));
	return {
		destroy() {
			cancelAnimationFrame(f);
			nav = null;
			ready = false;
		}
	};
}

/** On a sub-menu's wrapper, a child of that `<nav>`, right after its link. Its one child is the menu itself. */
export function subslide(node: HTMLElement) {
	const s: Sub = {
		h: 0,
		a: 1,
		b: 1,
		ghost: false,
		after: node.previousElementSibling,
		waiting: false,
		fresh: false
	};
	if (ready && !reduce()) {
		// the same menu was closing: open again from where it is, as the old slide did
		const old = [...subs].find(([, g]) => g.ghost && g.after === s.after);
		s.a = old ? shown(old[1]) : 0;
		if (old) {
			old[0].remove();
			subs.delete(old[0]);
		}
		s.waiting = s.fresh = true;
		schedule();
	}
	subs.set(node, s);
	sizes().observe(node);
	return {
		destroy() {
			sizes().unobserve(node);
			subs.delete(node);
			if (!ready || reduce() || !s.h || !s.after?.isConnected || !nav) return;
			const ghost = node.cloneNode(true) as HTMLElement;
			ghost.inert = true;
			ghost.setAttribute('aria-hidden', 'true');
			// takes no room: the links below are already where they end up, and are moved back by play()
			Object.assign(ghost.style, {
				height: `${s.h}px`,
				marginBottom: `${LESS - s.h}px`,
				flex: 'none',
				userSelect: 'none',
				pointerEvents: 'none'
			});
			s.after.after(ghost);
			subs.set(ghost, {
				...s,
				a: s.fresh ? s.a : shown(s),
				b: 0,
				ghost: true,
				waiting: false,
				fresh: true
			});
			schedule();
		}
	};
}

function play() {
	pending = false;
	if (!nav) return;
	const t = now();
	let far = 0;
	for (const s of subs.values()) {
		if (!s.fresh) s.a = shown(s);
		s.fresh = false;
		s.b = s.ghost ? 0 : 1;
		far = Math.max(far, Math.abs(s.b - s.a));
	}
	for (const a of moving) a.cancel();
	moving = [];
	const id = ++run.id;
	run = { at: t, dur: Math.max(1, DUR * far), id };
	if (!far) return finish(id);

	const opts = { duration: run.dur, easing: EASE, fill: 'forwards' } as const;
	const move = (el: Element, from: number, to: number, o: KeyframeAnimationOptions = opts) =>
		from !== to && moving.push(el.animate([{ transform: `translateY(${from}px)` }, { transform: `translateY(${to}px)` }], o));
	let off = 0; // how far the next piece is from where the layout put it, at the start
	for (const el of nav.children) {
		const s = subs.get(el as HTMLElement);
		if (!s) {
			move(el, off, 0);
			continue;
		}
		const far = s.h - LESS;
		const inner = el.firstElementChild!;
		Object.assign((el as HTMLElement).style, {
			overflow: 'clip',
			userSelect: 'none'
		});
		move(el, off - (1 - s.a) * far, -(1 - s.b) * far);
		move(inner, (1 - s.a) * far, (1 - s.b) * far);
		const fade = (frames: Keyframe[]) => moving.push(el.animate(frames, { duration: run.dur, fill: 'forwards' }));
		if (s.a === 0) fade([{ opacity: 0 }, { opacity: 1, offset: FADE }, { opacity: 1 }]);
		if (s.b === 0) fade([{ opacity: 1 }, { opacity: 1, offset: 1 - FADE }, { opacity: 0 }]);
		off += s.ghost ? s.a * far : -(1 - s.a) * far;
	}
	Promise.all(moving.map((a) => a.finished)).then(
		() => finish(id),
		() => {}
	);
}

/** The slide is over: the old menus go, and nothing is left moved or clipped. */
function finish(id: number) {
	if (id !== run.id) return;
	for (const [el, s] of subs) {
		if (s.ghost) {
			el.remove();
			subs.delete(el);
		} else Object.assign(el.style, { overflow: '', userSelect: '' });
	}
	for (const a of moving) a.cancel();
	moving = [];
}
