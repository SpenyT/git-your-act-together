<script lang="ts" module>
	// heights as drawn, by line; a line not drawn yet counts as the average. Kept across visits: the next one opens with
	// real heights, so the window and the spacers don't shift once it has measured.
	const heights = new Map<string, number>();
</script>

<script lang="ts">
	import { kindLabel } from '#lib/labels.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { capacityOn } from '#lib/state/plan-input.js';
	import { filters } from '#lib/state/filters.svelte.js';
	import { act, ui, warn } from '#lib/state/ui.svelte.js';
	import { canPin } from '#lib/calendar.js';
	import { elastic, firstAllowed, holdOrder, moreWaits, squeeze, waitEnd } from '#lib/timeline.js';
	import Select from '#lib/components/Select.svelte';
	import { lava as startLava, type Lava } from '#lib/lava.js';
	import { tick, untrack } from 'svelte';
	import { fade, slide, type SlideParams } from 'svelte/transition';
	import { expoOut } from 'svelte/easing';
	import { prefersReducedMotion } from 'svelte/motion';
	import { projectColor } from '#lib/color.js';
	import { addDays, dayMonth, daysBetween, fmtMinutes, localDate, monthName, narrowWeekday, parseDay, relativeDay, shortWeekday } from '#lib/date.js';
	import type { Item } from '#lib/supabase.js';
	import FilterChips from '#lib/components/FilterChips.svelte';
	import ProjectTag from '#lib/components/ProjectTag.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';
	import { keyOff, typing } from '#lib/shortcuts.js';
	import Icon from '#lib/components/Icon.svelte';
	// no fade-in on a phone: a tab change there should be instant
	const fadeMs = () => (prefersReducedMotion.current || growing || matchMedia('(max-width: 899px)').matches ? 0 : 260);

	const MIN_DAYS = 21;
	// folding a project (or items coming and going) slides their rows open and shut instead of snapping
	const glide = () => ({ duration: prefersReducedMotion.current || growing ? 0 : 280, easing: expoOut });
	/**
	 * True while the chart builds the lines that came near the view as it scrolls (see `win`): those rows were there
	 * all along, so they appear without sliding in. Hundreds of row animations were most of a busy
	 * chart's scroll stutter.
	 */
	let growing = false;
	/** `slide`, except for rows that only came into view: slide() reads computed style even at duration 0. */
	const glideRow = (node: Element, p: SlideParams) => (growing ? { duration: 0 } : slide(node, p));
	function grow(set: () => void) {
		growing = true;
		set();
		setTimeout(() => (growing = false));
	}
	const today = $derived(data.today);

	interface Station {
		i: number;
		minutes: number;
		pinned: boolean;
	}

	/** Planned minutes per item per day offset, read straight from the plan. */
	const stations = $derived.by(() => {
		const map = new Map<string, Station[]>();
		data.plan.days.forEach((d, i) =>
			d.chunks.forEach((c) => {
				const list = map.get(c.item_id) ?? [];
				const same = list.find((s) => s.i === i);
				if (same) {
					same.minutes += c.minutes;
					same.pinned ||= c.pinned;
				} else list.push({ i, minutes: c.minutes, pinned: c.pinned });
				map.set(c.item_id, list);
			})
		);
		return map;
	});
	const short = $derived(new Map(data.plan.overloaded.map((o) => [o.item_id, o.minutes])));

	/** One row of the chart: an item, or a parent summing up its subtasks (`kids` > 0). */
	interface Line {
		item: Item;
		due: string;
		dueIdx: number;
		start: number;
		end: number;
		st: Station[];
		short: number;
		kids: number;
		sub: boolean;
		/** Waits on something that is not done yet: a grey hatch up to where it ends, then its own colour up to the first node, and a lock. */
		blocked: boolean;
		/** The last day (offset) the work it waits on occupies, -1 when nothing holds it up. */
		waitUntil: number;
		/** The last node: the route ends here, and a dotted tail runs on to the deadline. */
		last: number;
		/** Minutes planned for today: what has to be worked on now. */
		todayMin: number;
		/** 2 overdue, 1 work planned today, 0 neither: the first thing the chart sorts by. */
		press: number;
	}

	const isOpen = (i: Item) => !i.done_at && (data.loggedByItem.get(i.id) ?? 0) < i.est_minutes;

	// ---- Lookups built in one pass when the data changes: a row never scans every item ----
	/** The open subtasks of each item. */
	const openKids = $derived.by(() => {
		const out = new Map<string, Item[]>();
		for (const k of data.items) if (k.parent_id && isOpen(k)) (out.get(k.parent_id) ?? out.set(k.parent_id, []).get(k.parent_id)!).push(k);
		return out;
	});
	/** The top-level items of each top-level project (its sub-projects' too) that still have work in them. */
	const topsByRoot = $derived.by(() => {
		const out = new Map<string, Item[]>();
		for (const i of data.items) {
			const root = data.rootOf(i.project_id);
			if (root && !i.parent_id && (isOpen(i) || openKids.has(i.id))) (out.get(root) ?? out.set(root, []).get(root)!).push(i);
		}
		return out;
	});
	/** What holds each item up and is not done yet (one engine call for all of them, in data). */
	const blockers = (id: string) => data.blockers(id);
	/** The dated items that wait on something, in order, with what they wait on (those with nothing add nothing to the loops below). */
	const blockersOf = $derived(data.items.filter((i) => data.blockersOf.has(i.id)).map((i) => [i.id, data.blockers(i.id)] as const));
	/** The last day each item's work occupies (its deadline when nothing is planned), and each project's: the latest of its items. */
	const endsOf = $derived.by(() => {
		const out = new Map<string, number>();
		const put = (id: string | null | undefined, v: number) => id && out.set(id, Math.max(out.get(id) ?? -1, v));
		for (const i of data.items) {
			const own = stations.get(i.id);
			const kids = (openKids.get(i.id) ?? []).flatMap((k) => stations.get(k.id) ?? []);
			const all = [...(own ?? []), ...kids];
			const v = all.length ? Math.max(...all.map((s) => s.i)) : Math.max(0, daysBetween(today, localDate(i.due_at)));
			put(i.id, v);
			if (!i.parent_id && (isOpen(i) || openKids.has(i.id))) {
				put(i.project_id, v);
				put(data.rootOf(i.project_id), v);
			}
		}
		return out;
	});

	// ---- The lock: hover or click it to see what it waits on, and light those rows and the rows waiting on it ----
	let lockHover = $state<string | null>(null);
	/** Clicking the lock keeps the tied bars ringed after the pointer has gone. */
	let lockPinned = $state<string | null>(null);
	const lockOf = $derived(lockPinned ?? lockHover);
	/** The item, what holds it up, and what it holds up (the projects among them light their own rows). */
	// a selected bar ties in what it waits on and what waits on it the same way a lock does
	let sel = $state<string | null>(null);
	const focus = $derived(lockOf ?? sel);
	const lit = $derived.by(() => {
		if (!focus) return null;
		const out = new Set([focus, ...blockers(focus)]);
		for (const [id, on] of blockersOf) if (on.includes(focus)) out.add(id);
		return out;
	});
	/** Everything an item waits on, its own and what it takes on from where it sits, each met (done) or not. */
	function requirements(id: string): { on: string; met: boolean }[] {
		const open = blockers(id);
		const all = [...new Set([...data.waitsOf(id), ...data.inheritedWaits(id).map((w) => w.on)])];
		return all.map((on) => ({ on, met: !open.includes(on) })).sort((a, b) => +a.met - +b.met);
	}
	const isLit = (i: Item) => !!lit && (lit.has(i.id) || lit.has(i.project_id ?? '') || lit.has(data.rootOf(i.project_id) ?? ''));

	function line(item: Item, sub: boolean): Line {
		const kids = openKids.get(item.id) ?? [];
		let st = stations.get(item.id) ?? [];
		if (kids.length) {
			// a parent shows its subtasks' work added up, day by day
			const sum = new Map<number, Station>();
			for (const s of kids.flatMap((k) => stations.get(k.id) ?? [])) {
				const at = sum.get(s.i) ?? { i: s.i, minutes: 0, pinned: false };
				sum.set(s.i, { i: s.i, minutes: at.minutes + s.minutes, pinned: at.pinned || s.pinned });
			}
			st = [...sum.values()].sort((a, b) => a.i - b.i);
		}
		const due = localDate(item.due_at);
		const dueIdx = daysBetween(today, due);
		const end = Math.max(0, dueIdx);
		const todayMin = st.find((s) => s.i === 0)?.minutes ?? 0;
		return {
			item,
			due,
			dueIdx,
			start: Math.min(end, st.length ? Math.min(...st.map((s) => s.i)) : 0),
			end,
			st,
			short: kids.length ? kids.reduce((s, k) => s + (short.get(k.id) ?? 0), 0) : (short.get(item.id) ?? 0),
			kids: kids.length,
			sub,
			blocked: blockers(item.id).length > 0,
			waitUntil: waitEnd(blockers(item.id).map((b) => endsOf.get(b) ?? -1)),
			last: st.length ? Math.max(...st.map((s) => s.i)) : end,
			todayMin,
			press: dueIdx < 0 ? 2 : todayMin > 0 ? 1 : 0
		};
	}

	/** Most pressing first (overdue, then work due today), then the soonest deadline. */
	const urgent = (a: Line, b: Line) => b.press - a.press || a.dueIdx - b.dueIdx || a.item.title.localeCompare(b.item.title);

	// ---- Projects fold down to their one dominating line: the most pressing top-level item ----
	const KEY = 'tl-collapsed';
	function saved(): Set<string> {
		try {
			return new Set<string>(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
		} catch {
			return new Set();
		}
	}
	let collapsed = $state(saved());
	function toggle(id: string) {
		const next = new Set(collapsed);
		if (!next.delete(id)) next.add(id);
		collapsed = next;
		try {
			localStorage.setItem(KEY, JSON.stringify([...next]));
		} catch {
			/* private mode: the fold just will not persist */
		}
	}

	let tl = $state<HTMLElement>();
	// ---- Views: this week (Monday to Sunday, fixed), the next 7 days, or the whole timeline ----
	type View = 'week' | 'next7' | 'full';
	const VIEWS: { id: View; label: () => string }[] = [
		{ id: 'week', label: m.tl_view_week },
		{ id: 'next7', label: m.tl_view_next7 },
		{ id: 'full', label: m.tl_view_full }
	];
	function savedView(): View {
		try {
			const v = localStorage.getItem('tl-view');
			return v === 'week' || v === 'next7' ? v : 'full';
		} catch {
			return 'full';
		}
	}
	let view = $state<View>(savedView());
	function setView(v: View) {
		view = v;
		try {
			localStorage.setItem('tl-view', v);
		} catch {
			/* private mode: the view just will not persist */
		}
	}
	const weekly = $derived(view !== 'full');
	/** The days shown before today: this week starts on Monday. */
	const back = $derived(view === 'week' ? (parseDay(today).getDay() + 6) % 7 : 0);
	/** In a week view a route shows when it has work, or its deadline, in the seven days (overdue work is today's). */
	const inWeek = (it: Line) => it.st.some((s) => s.i <= 6 - back) || it.dueIdx <= 6 - back;
	// the page opens with its day header only, and works out its rows a frame later: both in one task was a freeze on a busy account
	let settled = $state(false);
	$effect(() => {
		const r = requestAnimationFrame(() => setTimeout(() => (settled = true)));
		return () => cancelAnimationFrame(r);
	});
	// ---- Sorting: by project or all tasks in one list, in one of four orders. A change never moves the rows by itself:
	// they keep their places ("not re-sorted") until the sort is picked again or the re-sort arrow is pressed ----
	type Level = 'project' | 'all';
	type Sort = 'urgent' | 'due' | 'start' | 'name';
	const SORTS: { id: Sort; label: () => string }[] = [
		{ id: 'urgent', label: m.tl_sort_urgent },
		{ id: 'due', label: m.tl_sort_due },
		{ id: 'start', label: m.tl_sort_start },
		{ id: 'name', label: m.tl_sort_name }
	];
	function savedSort(): { level: Level; sort: Sort } {
		try {
			const v = JSON.parse(localStorage.getItem('tl-sort') ?? '{}');
			return { level: v.level === 'all' ? 'all' : 'project', sort: SORTS.some((s) => s.id === v.sort) ? v.sort : 'urgent' };
		} catch {
			return { level: 'project', sort: 'urgent' };
		}
	}
	let order = $state(savedSort());
	const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
	const lineCmp: Record<Sort, (a: Line, b: Line) => number> = {
		urgent,
		due: (a, b) => a.dueIdx - b.dueIdx || byName(a.item.title, b.item.title),
		start: (a, b) => a.start - b.start || a.dueIdx - b.dueIdx || byName(a.item.title, b.item.title),
		name: (a, b) => byName(a.item.title, b.item.title)
	};
	/** The order every row would have if sorted now, as one list of keys (projects and items). */
	const fresh = $derived(
		(settled ? data.liveProjects : [])
			.filter((c) => !c.parent_id && filters.visible(c.id))
			.map((project) => {
				// a row per top-level project, with what is in its sub-projects too; a parent's subtasks follow it in the same order
				const cmp = lineCmp[order.sort];
				const tops = (topsByRoot.get(project.id) ?? []).map((top) => line(top, false)).sort(cmp);
				const lines = tops.flatMap((top) => [top, ...(openKids.get(top.item.id) ?? []).map((k) => line(k, true)).sort(cmp)]);
				return {
					project,
					color: projectColor(project.color),
					items: weekly ? lines.filter(inWeek) : lines,
					press: Math.max(0, ...tops.map((t) => t.press)),
					todayMin: tops.reduce((s, t) => s + t.todayMin, 0),
					nextDue: Math.min(...tops.map((t) => t.dueIdx)),
					first: Math.min(...tops.map((t) => t.start))
				};
			})
			.filter((r) => r.items.length)
			.sort(
				{
					urgent: (a: P, b: P) => b.press - a.press || a.nextDue - b.nextDue || a.project.code.localeCompare(b.project.code),
					due: (a: P, b: P) => a.nextDue - b.nextDue || byName(a.project.code, b.project.code),
					start: (a: P, b: P) => a.first - b.first || a.nextDue - b.nextDue || byName(a.project.code, b.project.code),
					name: (a: P, b: P) => byName(a.project.name || a.project.code, b.project.name || b.project.code)
				}[order.sort]
			)
	);
	type P = { project: (typeof data.projects)[number]; press: number; nextDue: number; first: number };
	const freshKeys = $derived(
		order.level === 'all'
			? fresh
					.flatMap((r) => r.items)
					.sort(lineCmp[order.sort])
					.map((l) => l.item.id)
			: fresh.flatMap((r) => [`p:${r.project.id}`, ...r.items.map((l) => l.item.id)])
	);
	/** The order the rows were last sorted in: null until the first rows arrive. */
	let held = $state<string[] | null>(null);
	$effect(() => {
		if (held === null && freshKeys.length) held = freshKeys;
	});
	const keys = $derived(held ? holdOrder(held, freshKeys) : freshKeys);
	const stale = $derived(keys.some((k, i) => k !== freshKeys[i]));
	function resort(next: Partial<typeof order> = {}) {
		order = { ...order, ...next };
		try {
			localStorage.setItem('tl-sort', JSON.stringify(order));
		} catch {
			/* private mode: the sort just will not persist */
		}
		held = null;
	}
	const rows = $derived.by(() => {
		const at = new Map(keys.map((k, i) => [k, i]));
		const place = (k: string) => at.get(k) ?? 0;
		const byPlace = (a: Line, b: Line) => place(a.item.id) - place(b.item.id);
		const rowOf = (r: (typeof fresh)[number], kept: Line[], key: string, flat: boolean) => {
			const folded = !flat && collapsed.has(r.project.id);
			const shown = folded ? kept.slice(0, 1) : kept; // folded, a project shows its first line
			return { ...r, key, flat, items: kept, shown, folded, hidden: kept.length - shown.length };
		};
		if (order.level === 'all') {
			return fresh
				.flatMap((r) => r.items.map((l) => ({ r, l })))
				.sort((a, b) => byPlace(a.l, b.l))
				.map(({ r, l }) => rowOf(r, [l], l.item.id, true));
		}
		return [...fresh].sort((a, b) => place(`p:${a.project.id}`) - place(`p:${b.project.id}`)).map((r) => rowOf(r, [...r.items].sort(byPlace), r.project.id, false));
	});

	// ---- Only the lines near the view are built: a spacer above and one below stand in for the rest. Building every
	// route froze a busy chart, and building them in batches as it scrolled left them all in the page afterwards, so every
	// later style pass walked all of them (opening an item after a full scroll: 1.4 s on a busy account, 4x CPU) ----
	const OVER = 800; // px built past each edge of the viewport
	// the routes come in a task after the header's: working out every row and drawing the first ones together was a freeze
	let drawn = $state(false);
	$effect(() => {
		if (!settled || drawn) return;
		void rows.length;
		const t = setTimeout(() => grow(() => (drawn = true)));
		return () => clearTimeout(t);
	});
	// The first build is the screen alone; the margin around it grows a step a frame after (a few lines each), so no
	// task builds and lays out the whole window at once.
	let over = $state(0);
	$effect(() => {
		if (!drawn || over >= OVER) return;
		let t = 0;
		const r = requestAnimationFrame(() => (t = setTimeout(() => grow(() => (over = Math.min(OVER, over + OVER / 4))))));
		return () => (cancelAnimationFrame(r), clearTimeout(t));
	});
	/** One line of the chart: a project's header (`ii` -1) or one of its items. */
	type ChartLine = { key: string; ri: number; ii: number };
	const lines = $derived.by(() => {
		const out: ChartLine[] = [];
		rows.forEach((r, ri) => {
			if (!r.flat) out.push({ key: 'p:' + r.key, ri, ii: -1 });
			r.shown.forEach((it, ii) => out.push({ key: it.item.id, ri, ii }));
		});
		return out;
	});
	const lineIndex = $derived(new Map(lines.map((l, i) => [l.key, i])));
	let measured = $state(0); // bumped when a drawn height changed
	const offsetsOf = $derived.by(() => {
		void measured;
		const avg = heights.size ? [...heights.values()].reduce((a, b) => a + b, 0) / heights.size : 56;
		const at = new Float64Array(lines.length + 1);
		lines.forEach((l, i) => (at[i + 1] = at[i] + (heights.get(l.key) ?? avg)));
		return at;
	});
	/** Where the view is, from the top of the first line. */
	let viewport = $state({ top: 0, h: 900 });
	// lines that stay built wherever the viewport is: the keyboard's, the selected route's (its popover peels from it), one being dragged
	let focusKey = $state<string | null>(null);
	const kept = $derived.by(() => [focusKey, sel, drag?.it.item.id, bdrag?.it.item.id, dueDrag?.id].flatMap((k) => (k && lineIndex.has(k) ? [lineIndex.get(k)!] : [])));
	/** The first line built and the one past the last. */
	const win = $derived.by(() => {
		const [lo, hi] = [viewport.top - over, viewport.top + viewport.h + over];
		// new heights alone never rebuild it (only the spacers follow them): the window moves when the view or the lines do
		const offsets = untrack(() => offsetsOf);
		// binary search for the first line ending below `lo`, then walk to `hi`
		let a = 0;
		for (let n = lines.length; n > 0; ) {
			const half = n >> 1;
			if (offsets[a + half + 1] < lo) {
				a += half + 1;
				n -= half + 1;
			} else n = half;
		}
		let b = a;
		while (b < lines.length && offsets[b] < hi) b++;
		return [Math.min(a, ...kept), Math.max(b, ...kept.map((k) => k + 1))];
	});

	// the header carried to the top of the window takes its room from the spacer above
	const carried = $derived.by(() => {
		void measured;
		const l = lines[win[0]];
		return l && l.ii !== -1 && !rows[l.ri].flat ? (heights.get('p:' + rows[l.ri].key) ?? 0) : 0;
	});
	const pad = $derived([Math.max(0, offsetsOf[win[0]] - carried), offsetsOf[lines.length] - offsetsOf[win[1]]]);
	type Built = (typeof rows)[number] & { head: boolean; at: number; from: number }; // at, from: its place in `rows`
	// the same slice of the same row is the same object, so the rows still in viewport are not drawn again
	let slices = new Map<string, Built>();
	let slicesOf: typeof rows | null = null;
	/** The rows to build: the projects with a line in the window, cut to those lines. */
	const cut = $derived.by(() => {
		if (!drawn) return [];
		if (slicesOf !== rows) {
			slices = new Map();
			slicesOf = rows;
		}
		const out: Built[] = [];
		for (let i = win[0]; i < win[1]; ) {
			const ri = lines[i].ri;
			let j = i;
			while (j < win[1] && lines[j].ri === ri) j++;
			// a project cut at the top of the window still gets its header: it sticks under the days while its rows are in view
			const head = lines[i].ii === -1 || (i === win[0] && !rows[ri].flat);
			const [from, to] = [lines[i].ii === -1 ? 0 : lines[i].ii, lines[j - 1].ii + 1];
			const k = `${ri}:${head}:${from}:${to}`;
			let c = slices.get(k);
			if (!c) slices.set(k, (c = { ...rows[ri], head, at: ri, from, shown: rows[ri].shown.slice(from, to) }));
			out.push(c);
			i = j;
		}
		return out;
	});
	// The window follows the viewport: on a wide screen the chart scrolls in its own box, else the page does. Read at most once
	// a frame, and only rects (no offsetTop of a sticky header, which moves with the scroll).
	$effect(() => {
		const box = tl?.closest<HTMLElement>('.scroller');
		const top = tl?.querySelector<HTMLElement>('.virt-top');
		if (!box || !top) return;
		let frame = 0;
		const read = () => {
			frame = 0;
			const own = matchMedia('(min-width: 900px)').matches;
			const r = own ? box.getBoundingClientRect() : null;
			const [vt, vh] = r ? [r.top, box.clientHeight] : [0, innerHeight];
			const next = { top: vt - top.getBoundingClientRect().top, h: vh };
			// a new window once the viewport has moved a quarter of the margin built around it
			if (Math.abs(next.top - viewport.top) < OVER / 4 && next.h === viewport.h) return;
			grow(() => (viewport = next));
		};
		const on = () => (frame ||= requestAnimationFrame(read));
		document.addEventListener('scroll', on, { capture: true, passive: true });
		addEventListener('resize', on);
		on();
		return () => {
			document.removeEventListener('scroll', on, { capture: true });
			removeEventListener('resize', on);
			cancelAnimationFrame(frame);
		};
	});
	// The lines built are measured (a grid cell is as tall as its row): the spacers and the window come from real heights.
	// A ResizeObserver gets the sizes from the layout the browser does anyway; reading offsetHeight after a build forced one.
	const sizes = new ResizeObserver((entries) => {
		let changed = false;
		for (const e of entries) {
			const [k, h] = [(e.target as HTMLElement).dataset.ln!, e.borderBoxSize[0].blockSize];
			if (h > 0 && Math.abs((heights.get(k) ?? 0) - h) > 0.5) {
				heights.set(k, h);
				changed = true;
			}
		}
		if (changed) measured++;
	});
	$effect(() => () => sizes.disconnect());
	function measure(el: HTMLElement) {
		sizes.observe(el);
		return { destroy: () => sizes.unobserve(el) };
	}
	function onFocusIn(e: FocusEvent) {
		const el = e.target as Element;
		focusKey = (el.closest('[data-line]') as HTMLElement | null)?.dataset.line ?? (el.closest('[data-ln]') as HTMLElement | null)?.dataset.ln ?? null;
	}

	const span = $derived(Math.max(MIN_DAYS, ...rows.flatMap((r) => r.shown.map((i) => i.end + 4))));
	const dates = $derived(weekly ? Array.from({ length: 7 }, (_, i) => addDays(today, i - back)) : Array.from({ length: span }, (_, i) => addDays(today, i)));
	// in a week view the seven days share the chart's width
	let scW = $state(0);
	const fillDay = $derived(weekly && scW && tl ? Math.floor((scW - (parseFloat(getComputedStyle(tl).getPropertyValue('--label')) || 0)) / 7) : 0);
	/** How full a shown day is already (0 to 1 and over), from the plan: the week views show it under the day. */
	const load = (i: number) => {
		const d = data.plan.days[i - back];
		return d && d.capacity ? d.used / d.capacity : 0;
	};
	/** T: back to today (the first column of the whole timeline). */
	function toToday() {
		tl?.parentElement?.scrollTo({ left: 0, behavior: prefersReducedMotion.current ? 'auto' : 'smooth' });
	}
	function pageKey(e: KeyboardEvent) {
		if (e.key === 'Escape' && replan) {
			replan = null;
			return;
		}
		if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || keyOff(e) || typing(e.target) || (e.target as Element).closest?.('dialog, [popover]')) return;
		const v = ({ '1': 'week', '2': 'next7', '3': 'full' } as const)[e.key as '1' | '2' | '3'];
		if (v) setView(v);
		else if (e.key === 't' || e.key === 'T') toToday();
		else return;
		e.preventDefault();
	}
	const isWeekend = (d: string) => [0, 6].includes(parseDay(d).getDay());
	/** Days with no study time: routes skip them, so say why. */
	const offDays = $derived(new Set(dates.filter((d) => capacityOn(data, d) === 0)));
	const label = (item: Item) => {
		const parent = item.parent_id ? data.itemById.get(item.parent_id) : undefined;
		return parent ? `${parent.title} › ${item.title}` : item.title;
	};

	/** The day header's height: the project headers stick just under it. */
	let scaleH = $state(0);

	// ---- A day's work, in a popover ----
	let pop = $state<HTMLElement>();
	let popDay = $state<number | null>(null);
	let popAt = $state({ x: 0, y: 0 });
	const popPlan = $derived(popDay === null ? undefined : data.plan.days[popDay]);
	function openDay(node: HTMLElement, i: number) {
		const r = node.getBoundingClientRect();
		popDay = i;
		popAt = { x: Math.max(8, Math.min(r.left - 8, innerWidth - 340)), y: Math.min(r.bottom + 8, innerHeight - 260) };
		pop?.showPopover();
	}
	const closePop = () => pop?.hidePopover();
	// a node opens the list of the tasks it stands for; each can be pulled out of it along the route
	let npop = $state<HTMLElement>();
	let nodeOf = $state<{ it: Line; i: number } | null>(null);
	let nodeAt = $state({ x: 0, y: 0 });
	const nodeTasks = $derived(nodeOf ? sessionsOn(nodeOf.it, nodeOf.i, '') : []);
	let pressedNode = false;
	function click(e: MouseEvent, it: Line, s: Station) {
		const again = pressedNode;
		pressedNode = false;
		if (afterDrag) {
			afterDrag = false;
			return;
		}
		if (again) return; // its list was open: the press dismissed it, and the click leaves it closed
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		nodeOf = { it, i: s.i };
		nodeAt = { x: Math.max(8, Math.min(r.left - 8, innerWidth - 340)), y: Math.min(r.bottom + 10, innerHeight - 260) };
		npop?.showPopover();
	}
	/** The store's skip of a session, by another name (the guard's pattern for skipped tests is a bare call of it). */
	const skipOn = (id: string, date: string) => data.skip.call(data, id, date);
	const focusIn = (n: HTMLElement) => n.focus();
	const closePops = () => [npop, pop, bpop].forEach((p) => p?.matches(':popover-open') && p.hidePopover());
	/** Each open item's line (its own route), to find the route a day's task belongs to. */
	const lineOf = $derived(new Map(rows.flatMap((r) => r.items.map((l) => [l.item.id, l] as const))));
	/** The route a task is drawn on: its own, or its parent's summary. */
	const routeOf = (id: string) => lineOf.get(id) ?? lineOf.get(data.itemById.get(id)?.parent_id ?? '');
	/** The day's tasks grouped by project. */
	const dayGroups = $derived.by(() => {
		const by = new Map<string, NonNullable<typeof popPlan>['chunks']>();
		for (const c of popPlan?.chunks ?? []) {
			const pid = data.itemById.get(c.item_id)?.project_id ?? '';
			(by.get(pid) ?? by.set(pid, []).get(pid)!).push(c);
		}
		return [...by];
	});
	// ---- Moving work to another day: by dragging a node, with the arrow keys, or from the day's popover ----
	interface Move {
		id: string;
		from: string;
		to: string;
		minutes: number;
		pinned: boolean;
	}
	/** Say no, and report that nothing moved. */
	function refuse(text: string): false {
		warn(text);
		return false;
	}
	/**
	 * Move sessions to another day and pin them there. One step to undo, whatever the number of
	 * items. Refused before today and after the last day the work can happen (the calendar's rule).
	 */
	/** Why these moves can't happen, or null: not before today, not after the last day the work can happen. */
	function refusal(moves: Move[]): string | null {
		if (moves.some((x) => x.to < today)) return m.tl_move_before_today();
		if (moves.some((x) => !canPin(data.itemById.get(x.id)!, x.to, today, data.isExam(x.id)))) return m.tl_move_past_due();
		return null;
	}
	// ---- The expected date is a dot you can pull: never before the last task, past that it stretches like an elastic ----
	let dueDrag = $state<{ id: string; x0: number; e0: number; at: number; min: number } | null>(null);
	function setDue(it: Line, idx: number) {
		const id = it.item.id;
		const was = it.item.due_at;
		const t = new Date(was);
		const hm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
		const date = addDays(today, idx);
		const to = new Date(`${date}T${hm}`).toISOString();
		void data.updateItem(id, { due_at: to });
		act(m.tl_due_toast({ title: label(it.item), date: dayMonth(date) }), { undo: () => data.updateItem(id, { due_at: was }), redo: () => data.updateItem(id, { due_at: to }) });
	}
	const dueMin = (it: Line) => (it.st.length ? it.last : 0);
	function dueDown(e: PointerEvent, it: Line) {
		if (e.button !== 0) return;
		const d = (dueDrag = { id: it.item.id, x0: e.clientX, e0: it.end, at: it.end, min: dueMin(it) });
		const day = dayWidth();
		const mv = (ev: PointerEvent) => {
			const raw = d.e0 + (ev.clientX - d.x0) / day;
			dueDrag = { ...d, at: raw >= d.min ? raw : d.min - elastic((d.min - raw) * day, 0.9 * day, 0.6) / day };
		};
		const end = () => {
			window.removeEventListener('pointermove', mv);
			window.removeEventListener('pointerup', end);
			window.removeEventListener('pointercancel', end);
			const to = Math.max(d.min, Math.round(dueDrag?.at ?? d.e0));
			dueDrag = null;
			if (to !== d.e0) setDue(it, to);
		};
		window.addEventListener('pointermove', mv);
		window.addEventListener('pointerup', end);
		window.addEventListener('pointercancel', end);
	}
	function dueKey(e: KeyboardEvent, it: Line) {
		const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
		if (!by) return;
		e.preventDefault();
		const to = Math.max(dueMin(it), it.end + by);
		if (to !== it.end) setDue(it, to);
	}
	// ---- A requirement pushed later: what waits on it may already have work pinned in the days it now covers ----
	interface Replan {
		title: string;
		/** Only the pinned sessions the requirement now covers, moved to the day after it ends. */
		overlap: Move[];
		/** Every pinned session of those items, moved the same number of days. */
		all: Move[];
		before: ReturnType<typeof data.placement>;
	}
	let replan = $state<Replan | null>(null);
	let replanHow = $state<'overlap' | 'all'>('overlap');
	function pushedOver(moves: Move[]): Pick<Replan, 'overlap' | 'all'> | null {
		const ends = new Map<string, number>();
		for (const x of moves) {
			const rest = (stations.get(x.id) ?? []).filter((s) => !moves.some((y) => y.id === x.id && y.from === addDays(today, s.i))).map((s) => s.i);
			const ids = [x.id, data.itemById.get(x.id)?.parent_id].filter((v): v is string => !!v);
			for (const id of ids) ends.set(id, Math.max(ends.get(id) ?? -1, daysBetween(today, x.to), ...rest));
		}
		const out = { overlap: [] as Move[], all: [] as Move[] };
		for (const [dep, on] of blockersOf) {
			const end = Math.max(-1, ...on.map((b) => ends.get(b) ?? -1));
			if (end < 0 || ends.has(dep)) continue;
			const pins = (stations.get(dep) ?? []).filter((s) => s.pinned);
			const hit = pins.filter((s) => s.i <= end);
			if (!hit.length) continue;
			const by = end + 1 - Math.min(...hit.map((s) => s.i));
			const mv = (s: Station): Move => ({ id: dep, from: addDays(today, s.i), to: addDays(today, s.i + by), minutes: s.minutes, pinned: true });
			out.overlap.push(...hit.map(mv));
			out.all.push(...pins.map(mv));
		}
		return out.overlap.length ? out : null;
	}
	function replanNow() {
		const r = replan;
		replan = null;
		if (r) move(replanHow === 'all' ? r.all : r.overlap, r.title);
	}
	function replanUndo() {
		if (replan) data.setPlacement(replan.before);
		replan = null;
	}
	function move(moves: Move[], title: string): boolean {
		if (!moves.length) return false;
		const no = refusal(moves);
		if (no) return refuse(no);
		const ids = [...new Set(moves.map((x) => x.id))];
		const before = data.placement(ids);
		const over = pushedOver(moves);
		for (const x of moves) void data.pinSession(x.id, x.from, x.to, x.minutes, x.pinned);
		const after = data.placement(ids);
		act(m.tl_moved_toast({ title, date: dayMonth(moves[0].to) }), { undo: () => data.setPlacement(before), redo: () => data.setPlacement(after) });
		replan = over ? { title, ...over, before } : null;
		return true;
	}
	/** What a node stands for on day `i`: its item's session, or for a parent each subtask's. */
	function sessionsOn(it: Line, i: number, to: string): Move[] {
		const ids = it.kids ? (openKids.get(it.item.id) ?? []).map((k) => k.id) : [it.item.id];
		return ids.flatMap((id) => {
			const s = stations.get(id)?.find((x) => x.i === i);
			return s ? [{ id, from: addDays(today, i), to, minutes: s.minutes, pinned: s.pinned }] : [];
		});
	}
	const shift = (it: Line, i: number, by: number) => move(sessionsOn(it, i, addDays(today, i + by)), label(it.item));
	function laterBy(itemId: string, date: string, minutes: number, pinned: boolean, by: number) {
		const item = data.itemById.get(itemId);
		if (item) move([{ id: itemId, from: date, to: addDays(date, by), minutes, pinned }], label(item));
	}

	// ---- Drag a node to another day: the wax follows the pointer and merges where it lands ----
	const STRETCH = 0.9; // an elastic stop never gives more than this many days
	let drag = $state<{ it: Line; s: Station; from: number; x0: number; dx: number; moved: boolean; track: HTMLElement | null } | null>(null);
	const dayWidth = () => (tl ? parseFloat(getComputedStyle(tl).getPropertyValue('--day')) || 42 : 42);
	/** A drag ends in a click too; that one must not open the node. */
	let afterDrag = false;
	/** A node's radius, border included: the same sizes the CSS gives `.st`. */
	const ball = (minutes: number) => (16 + (Math.min(minutes, 180) / 180) * 8) / 2;
	/** Where a pointer `dx` px from day `from` is drawn: it follows, but before the first day its requirements allow it pulls like an elastic. */
	function pull(it: Line, from: number, dx: number) {
		if (!it.blocked) return dx;
		const day = dayWidth();
		const limit = (firstAllowed(it.waitUntil) - from) * day;
		return dx >= limit ? dx : limit - elastic(limit - dx, STRETCH * day, 0.7);
	}
	/** What a node pulled past its limit is held by: the requirement that ends last. */
	function heldBy(it: Line): string | null {
		const last = blockers(it.item.id).reduce<string | null>((a, b) => (a === null || (endsOf.get(b) ?? -1) > (endsOf.get(a) ?? -1) ? b : a), null);
		return last ? data.nameOf(last) : null;
	}
	const stretched = (it: Line) => !!drag && drag.moved && drag.it.item.id === it.item.id && it.blocked && drag.dx < (firstAllowed(it.waitUntil) - drag.from) * dayWidth();
	/** The first and last node pulled inward fold the sessions they pass onto their new day; days before what it waits on are off limits. */
	function planDrag(it: Line, from: number, by: number): { moves: Move[]; to: number } | null {
		const to = it.blocked ? Math.max(from + by, firstAllowed(it.waitUntil)) : from + by;
		if (to === from) return null;
		const moving = squeeze(it.st.map((s) => s.i), from, to);
		return { moves: moving.flatMap((i) => sessionsOn(it, i, addDays(today, to))), to };
	}
	// the wax: while it runs the route's real nodes step aside, and they come back in the frame after the data has moved (nothing glides twice)
	let wax: Lava | undefined;
	function waxOn(track: HTMLElement, it: Line, i: number, minutes: number, split: boolean, taskMin = minutes) {
		const day = dayWidth();
		const at = day * (i + 0.5);
		track.classList.add('lava');
		wax = startLava(track, {
			day,
			others: it.st.filter((s) => s.i !== i).map((s) => ({ x: day * (s.i + 0.5), r: ball(s.minutes) })),
			src: split ? { x: at, r: ball(minutes), to: ball(minutes) * (1 - 0.3 * (taskMin / minutes)) } : undefined,
			mov: split ? { x: at, r: ball(taskMin), from: 2 } : { x: at, r: ball(minutes) }
		});
	}
	async function waxOff(track: HTMLElement) {
		wax = undefined;
		await tick();
		requestAnimationFrame(() => track.classList.remove('lava'));
	}
	function waxStop() {
		wax?.stop();
		wax = undefined;
		tl?.querySelectorAll('.track.lava').forEach((t) => t.classList.remove('lava'));
	}
	/** The other nodes a node dragged from `from` to `to` takes in, as indices of the wax's others: what an end node
	 *  pulled inward folds up on its way (the squeeze), and whatever sits on the day it is over (a drop there merges). */
	function taken(it: Line, from: number, to: number): number[] {
		const folds = new Set(squeeze(it.st.map((s) => s.i), from, to));
		return it.st.filter((s) => s.i !== from).flatMap((s, k) => (folds.has(s.i) || s.i === to ? [k] : []));
	}
	/** A refused or empty drop of a plain node springs back instead of snapping (only when no wax was running). */
	let spring = $state<string | null>(null);
	function down(e: PointerEvent, it: Line, s: Station) {
		afterDrag = false;
		if (e.button !== 0) return;
		pressedNode = !!npop?.matches(':popover-open') && nodeOf?.it.item.id === it.item.id && nodeOf.i === s.i;
		const node = e.currentTarget as HTMLElement;
		node.setPointerCapture(e.pointerId);
		drag = { it, s, from: s.i, x0: e.clientX, dx: 0, moved: false, track: node.closest('.track') };
	}
	function dragMove(e: PointerEvent) {
		if (!drag) return;
		drag.dx = e.clientX - drag.x0;
		if (Math.abs(drag.dx) > 5) drag.moved = true;
		if (!drag.moved || prefersReducedMotion.current || !drag.track) return;
		if (!wax) waxOn(drag.track, drag.it, drag.from, drag.s.minutes, false);
		const dx = pull(drag.it, drag.from, drag.dx);
		wax?.to(dayWidth() * (drag.from + 0.5) + dx, taken(drag.it, drag.from, drag.from + Math.round(dx / dayWidth())));
	}
	function up() {
		const d = drag;
		drag = null;
		if (!d?.moved) return; // a plain click opens the node (onclick)
		afterDrag = true;
		const by = Math.round(d.dx / dayWidth());
		const plan = by ? planDrag(d.it, d.from, by) : null;
		const bad = plan ? refusal(plan.moves) : null;
		const run = () => {
			if (plan && !bad) move(plan.moves, label(d.it.item));
			else if (bad) warn(bad);
		};
		if (wax && d.track) {
			const track = d.track;
			wax.settle(dayWidth() * ((plan && !bad ? plan.to : d.from) + 0.5), () => {
				run();
				void waxOff(track);
			});
			return;
		}
		run();
		if (!plan || bad) {
			spring = d.it.item.id + ':' + d.from;
			setTimeout(() => (spring = null), 500);
		}
	}
	function cancelDrag() {
		drag = null;
		waxStop();
	}

	// ---- The bar itself: drag it to move all of its work the same number of days; click it to select it and see its tasks ----
	let bdrag: { it: Line; first: number; x0: number; dx: number; moved: boolean; track: HTMLElement; wasSel: boolean } | null = null;
	let bpop = $state<HTMLElement>();
	let barAt = $state({ x: 0, y: 0 });
	const selLine = $derived(sel ? lineOf.get(sel) : undefined);
	/** The selected route's work by day, each day with its tasks. */
	const barDays = $derived(selLine ? selLine.st.map((s) => ({ i: s.i, tasks: sessionsOn(selLine, s.i, '') })) : []);
	const heldUp = $derived(sel ? [...blockersOf].filter(([, on]) => on.includes(sel!)).map(([id]) => id) : []);
	// one listener on the whole chart, not five on every bar: a busy chart has hundreds
	const lineAt = (e: Event) => {
		const bar = (e.target as Element).closest?.('.line');
		const id = bar?.closest<HTMLElement>('.track')?.dataset.line;
		return bar && id ? { bar: bar as HTMLElement, it: lineOf.get(id) } : null;
	};
	function tlDown(e: PointerEvent) {
		const hit = lineAt(e);
		if (hit?.it) barDown(e, hit.it, hit.bar);
		else pan(e);
	}
	function tlClick(e: MouseEvent) {
		if (afterPan) return;
		const hit = lineAt(e);
		if (hit?.it) barClick(e, hit.it);
	}
	// ---- Holding the background and dragging pans the chart (a mouse or pen: a finger already scrolls it) ----
	let afterPan = false;
	function pan(e: PointerEvent) {
		const sc = tl?.parentElement;
		if (e.button !== 0 || e.pointerType === 'touch' || !sc) return;
		if ((e.target as Element).closest('button, a, input, .st, .line, .term, .label, .project-label, [popover]')) return;
		const [x0, y0, l0, t0] = [e.clientX, e.clientY, sc.scrollLeft, sc.scrollTop];
		let moved = false;
		const mv = (ev: PointerEvent) => {
			const [dx, dy] = [ev.clientX - x0, ev.clientY - y0];
			if (!moved && Math.hypot(dx, dy) < 4) return;
			moved = true;
			sc.classList.add('panning');
			sc.scrollLeft = l0 - dx;
			sc.scrollTop = t0 - dy;
		};
		const end = () => {
			removeEventListener('pointermove', mv);
			removeEventListener('pointerup', end);
			removeEventListener('pointercancel', end);
			sc.classList.remove('panning');
			if (!moved) return;
			afterPan = true; // the click that ends a pan opens nothing
			setTimeout(() => (afterPan = false));
		};
		addEventListener('pointermove', mv);
		addEventListener('pointerup', end);
		addEventListener('pointercancel', end);
	}
	function barDown(e: PointerEvent, it: Line, bar: HTMLElement) {
		afterDrag = false;
		pressedSel = sel === it.item.id;
		if (e.button !== 0 || !it.st.length) return;
		bar.setPointerCapture(e.pointerId);
		bdrag = { it, first: Math.min(...it.st.map((s) => s.i)), x0: e.clientX, dx: 0, moved: false, track: bar.closest('.track')!, wasSel: sel === it.item.id };
		addEventListener('pointermove', barMove);
		addEventListener('pointerup', barUp);
		addEventListener('pointercancel', barCancel);
	}
	function barMove(e: PointerEvent) {
		const d = bdrag;
		if (!d) return;
		d.dx = e.clientX - d.x0;
		if (Math.abs(d.dx) > 5) d.moved = true;
		if (d.moved) d.track.style.setProperty('--bar', `${pull(d.it, d.first, d.dx)}px`); // the nodes and the bar slide together; the deadline stays
	}
	/** A click on the bar selects it and opens its tasks; a second click unselects. */
	function barClick(e: MouseEvent, it: Line) {
		if (afterDrag) {
			afterDrag = false;
			return;
		}
		if (pressedSel) return; // the press already dismissed its list
		sel = it.item.id;
		barAt = { x: Math.max(8, Math.min(e.clientX - 20, innerWidth - 340)), y: Math.min(e.clientY + 14, innerHeight - 300) };
		bpop?.showPopover();
	}
	let pressedSel = false;
	async function barUp() {
		removeBar();
		const d = bdrag;
		bdrag = null;
		if (!d) return;
		if (!d.moved) return; // a plain click selects (onclick: a popover opened during the press would be dismissed by it)
		afterDrag = true;
		const by = Math.round(d.dx / dayWidth());
		const shift = d.it.blocked ? Math.max(by, firstAllowed(d.it.waitUntil) - d.first) : by;
		const moves = shift ? d.it.st.flatMap((s) => sessionsOn(d.it, s.i, addDays(today, s.i + shift))) : [];
		const bad = moves.length ? refusal(moves) : null;
		if (moves.length && !bad && move(moves, label(d.it.item))) {
			// the data has moved: hand the nodes back in the frame after Svelte has drawn them, so nothing glides twice
			await tick();
			d.track.classList.add('nobar');
			d.track.style.removeProperty('--bar');
			requestAnimationFrame(() => d.track.classList.remove('nobar'));
			return;
		}
		if (bad) warn(bad);
		d.track.classList.add('springbar');
		d.track.style.removeProperty('--bar');
		setTimeout(() => d.track.classList.remove('springbar'), 500);
	}
	function removeBar() {
		removeEventListener('pointermove', barMove);
		removeEventListener('pointerup', barUp);
		removeEventListener('pointercancel', barCancel);
	}
	function barCancel() {
		removeBar();
		bdrag?.track.style.removeProperty('--bar');
		bdrag = null;
	}

	// ---- A task pulled out of a node (or out of a day's list) along its route: the node divides, and the new one merges where it lands ----
	function peelDown(e: PointerEvent, task: { id: string; minutes: number; pinned: boolean }, it: Line, i: number) {
		const track = tl?.querySelector<HTMLElement>(`[data-line="${it.item.id}"]`);
		if (e.button !== 0 || !track) return;
		const day = dayWidth();
		const here = sessionsOn(it, i, '');
		const single = here.length === 1; // alone in its node: the node itself moves
		const total = here.reduce((n, x) => n + x.minutes, 0);
		const [x0, y0] = [e.clientX, e.clientY];
		let target = i;
		let started = false;
		const mv = (ev: PointerEvent) => {
			if (!started) {
				if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
				started = true;
				closePops();
				if (!prefersReducedMotion.current) waxOn(track, it, i, total, !single, task.minutes);
			}
			const raw = Math.max(0, Math.min(span - 1, (ev.clientX - track.getBoundingClientRect().left) / day - 0.5)); // sideways only
			const limit = it.blocked ? firstAllowed(it.waitUntil) : 0;
			const shown = raw >= limit ? raw : limit - elastic((limit - raw) * day, STRETCH * day, 0.7) / day;
			target = Math.max(limit, Math.round(raw));
			wax?.to(day * (shown + 0.5));
		};
		const end = () => {
			removeEventListener('pointermove', mv);
			removeEventListener('pointerup', up);
			removeEventListener('pointercancel', cancel);
		};
		const up = () => {
			end();
			if (!started) return;
			const plan =
				target === i
					? null
					: single
						? planDrag(it, i, target - i)
						: { to: target, moves: [{ id: task.id, from: addDays(today, i), to: addDays(today, target), minutes: task.minutes, pinned: task.pinned }] };
			const bad = plan ? refusal(plan.moves) : null;
			const run = () => {
				if (plan && !bad) move(plan.moves, label(data.itemById.get(task.id) ?? it.item));
				else if (bad) warn(bad);
			};
			if (wax) {
				wax.settle(day * ((plan && !bad ? plan.to : i) + 0.5), () => {
					run();
					void waxOff(track);
				});
			} else run();
		};
		const cancel = () => {
			end();
			waxStop();
		};
		addEventListener('pointermove', mv);
		addEventListener('pointerup', up);
		addEventListener('pointercancel', cancel);
	}
	/** Left and right arrows on a focused node move it a day, and keep the keyboard on it. */
	async function key(e: KeyboardEvent, it: Line, s: Station) {
		if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.ctrlKey || e.metaKey || e.altKey) return;
		e.preventDefault();
		const by = e.key === 'ArrowRight' ? 1 : -1;
		if (!shift(it, s.i, by)) return;
		await tick();
		tl?.querySelector<HTMLElement>(`[data-line="${it.item.id}"] [data-i="${s.i + by}"]`)?.focus();
	}
</script>

<svelte:head><title>{m.tl_title()}</title></svelte:head>

<div class="app-page tl-page">
	<header class="page-head">
		<div>
			<h1>{m.nav_timeline()}</h1>
			<p class="sub">{m.tl_sub()}</p>
		</div>
		<div class="page-tools">
			<div class="views" role="group" aria-label={m.tl_view_label()}>
				{#each VIEWS as v (v.id)}<button type="button" aria-pressed={view === v.id} onclick={() => setView(v.id)}>{v.label()}</button>{/each}
			</div>
			<div class="views" role="group" aria-label={m.tl_level_label()}>
				<button type="button" aria-pressed={order.level === 'project'} onclick={() => resort({ level: 'project' })}>{m.tl_level_project()}</button>
				<button type="button" aria-pressed={order.level === 'all'} onclick={() => resort({ level: 'all' })}>{m.tl_level_all()}</button>
			</div>
			<div class="sortbox" class:stale>
				<Select value={order.sort} options={SORTS.map((o) => ({ value: o.id, label: o.label() }))} ariaLabel={m.tl_sort_label()} onpick={(v) => resort({ sort: v })}>
					{#snippet lead()}<small>{m.tl_sort_lead()}</small>{/snippet}
				</Select>
				{#if stale}
					<Tooltip text={m.tl_resort()}>
						<button type="button" class="resort" aria-label={`${m.tl_not_resorted()}: ${m.tl_resort()}`} onclick={() => resort()}>
							<small>{m.tl_not_resorted()}</small><Icon name="resort" size={14} />
						</button>
					</Tooltip>
				{/if}
			</div>
			<FilterChips />
		</div>
	</header>

	{#if settled && !rows.length}
		<div class="card empty">
			<p>{data.items.length ? m.tl_nothing_left() : m.tl_no_deadlines()}</p>
			<button class="btn btn-primary" onclick={() => (ui.adding = true)}>{m.tl_add_item()}</button>
		</div>
	{:else}
		<div class="scroller card" tabindex="-1" bind:clientWidth={scW}>
			<div class="tl" class:intro={ui.intro} class:weekly style="--days: {dates.length}; --o: {back}; --scale-h: {scaleH}px{fillDay ? `; --day: ${fillDay}px` : ''}" bind:this={tl} role="presentation" onfocusin={onFocusIn} onpointerdown={tlDown} onclick={tlClick}>
				<div class="daygrid" aria-hidden="true">
					{#each dates as d, i (d)}<i class:now={i === back} class:past={i < back} in:fade|local={{ duration: fadeMs() }}></i>{/each}
				</div>
				<div class="corner"></div>
				<div class="scale" bind:clientHeight={scaleH}>
					{#each dates as d, i (d)}
						<button type="button" class="day" class:we={isWeekend(d)} class:now={i === back} class:off={offDays.has(d)} disabled={i < back} onclick={(e) => openDay(e.currentTarget, i - back)} in:fade|local={{ duration: fadeMs() }}>
							{#if i === 0 || d.endsWith('-01')}<b class="mon">{monthName(d)}</b>{/if}
							<span class="wd">{weekly ? shortWeekday(d) : narrowWeekday(d)}</span>
							<span class="dn num">{parseDay(d).getDate()}</span><span class="sr-only">{m.tl_day_open_aria({ date: dayMonth(d) })}</span>
							{#if weekly}<span class="load" aria-hidden="true"><i class:full={load(i) >= 1} style="width: {Math.min(100, load(i) * 100)}%"></i></span>{/if}
							</button>
					{/each}
				</div>

				<div class="virt-pad virt-top" style:height="{pad[0]}px" aria-hidden="true"></div>
				{#each cut as r (r.key)}
					{#if !r.flat && r.head}<div class="project-label" data-ln={'p:' + r.key} use:measure>
						<button
							type="button"
							class="project-toggle"
							aria-expanded={!r.folded}
							aria-label={(r.folded ? m.tl_expand : m.tl_collapse)({ project: r.project.code })}
							onclick={() => toggle(r.project.id)}
						>
							<span class="chev" class:open={!r.folded}><Icon name="right" size={14} /></span>
							<ProjectTag project={r.project} name />
							{#if r.todayMin}<span class="today num">{m.tl_today_time({ time: fmtMinutes(r.todayMin) })}</span>{/if}
							{#if r.hidden}<span class="more num">{m.tl_more_hidden({ count: r.hidden })}</span>{/if}
						</button>
					</div>
					<div class="project-gap"></div>{/if}
					{#each r.shown as it, ii (it.item.id)}
						<div class="label" data-ln={it.item.id} use:measure class:sub={it.sub && !r.flat} class:lit={isLit(it.item)} transition:glideRow|local={glide()}>
							<p class="t"><button class="edit-link" onclick={() => (ui.editing = it.item.id)}>{r.flat ? label(it.item) : it.item.title}</button></p>
							{#if it.blocked}
								{@const on = blockers(it.item.id)}
								<div class="w">
									<Tooltip>
										{#snippet tip()}
											<b class="rq-h">{m.tl_reqs()}</b>
											<ul class="rq">
												{#each requirements(it.item.id) as q (q.on)}
													<li class:met={q.met}>
														<Icon name={q.met ? 'check' : 'lock'} size={12} />
														<span>{data.nameOf(q.on)}</span>
														<em>{q.met ? m.tl_req_done() : m.tl_req_open()}</em>
													</li>
												{/each}
											</ul>
										{/snippet}
										<button
											type="button"
											class="wlock"
											class:on={lockPinned === it.item.id}
											aria-pressed={lockPinned === it.item.id}
											onmouseenter={() => (lockHover = it.item.id)}
											onmouseleave={() => (lockHover = null)}
											onfocus={() => (lockHover = it.item.id)}
											onblur={() => (lockHover = null)}
											onclick={() => (lockPinned = lockPinned === it.item.id ? null : it.item.id)}
											><Icon name="lock" size={12} /><span class="wn" aria-hidden="true">{data.nameOf(on[0])}</span>{#if on.length > 1}<span class="num" aria-hidden="true">{moreWaits(on.length)}</span>{/if}<span class="sr-only"
												>{m.card_blocked({ titles: on.map((id) => data.nameOf(id)).join(', ') })}</span
											></button
										>
									</Tooltip>
								</div>
							{/if}
							<p class="m">
								{#if r.flat}<ProjectTag project={r.project} />{/if}
								{#if data.kindOf(it.item.id)}<span class="kind">{kindLabel(data.kindOf(it.item.id))}</span>{/if}
								<span class:late={it.dueIdx < 0}>{it.dueIdx < 0 ? m.tl_overdue() : relativeDay(it.due, today)}</span>
								{#if it.kids}<span>{m.tl_day_done_in({ count: it.kids })}</span>{/if}
								{#if it.short}<span class="short num">{m.tl_wont_fit({ time: fmtMinutes(it.short) })}</span>{/if}
							</p>
						</div>
						<div
							class="track"
							transition:glideRow|local={glide()}
							class:sub={it.sub && !r.flat}
							class:waiting={it.blocked}
							class:early={it.blocked && it.waitUntil >= it.start}
							class:dim={!!sel && !isLit(it.item)}
							class:lit={isLit(it.item)}
							data-line={it.item.id}
							style="--c: {r.color}; --s: {it.start}; --e: {dueDrag?.id === it.item.id ? dueDrag.at : it.end}; --l: {it.last}; --w: {it.waitUntil}; --row: {r.at * 3 + r.from + ii}"
							role="group"
							aria-label={m.tl_route_label({ title: label(it.item), count: it.st.length, due: (data.isExam(it.item.id) ? m.tl_route_exam : m.tl_route_due)({ date: dayMonth(it.due) }), short: it.short ? m.track_runway_short({ time: fmtMinutes(it.short) }) : '' })}
						>
							{#if it.blocked}
								<i class="wait"></i>
								<i class="wait own"></i>
								{#if it.waitUntil >= it.start}<i class="tick"></i>{/if}
							{/if}
							<i class="line" class:tied={isLit(it.item) && focus !== it.item.id} class:sel={sel === it.item.id}></i>
							<i class="tail"></i>
							{#if stretched(it)}<span class="heldby" style="--k: {firstAllowed(it.waitUntil)}" transition:fade|local={{ duration: fadeMs() }}><Icon name="lock" size={11} />{m.tl_after({ title: heldBy(it) ?? '' })}</span>{/if}
							{#if it.short}<i class="over"></i>{/if}
							{#each it.st as s (s.i)}
								{@const dragging = drag?.it.item.id === it.item.id && drag.from === s.i && drag.moved}
								<button
									type="button"
									class="st"
									class:pin={s.pinned}
									class:early={it.blocked && s.i <= it.waitUntil}
									class:req={!!focus && it.item.id !== focus && s.i === it.last && blockers(focus).some((b) => b === it.item.id || b === it.item.project_id || b === data.rootOf(it.item.project_id))}
									class:dragging
									class:spring={spring === it.item.id + ':' + s.i}
									data-i={s.i}
									style="--i: {s.i}; --m: {Math.min(s.minutes, 180)}; --dx: {dragging && drag ? pull(it, s.i, drag.dx) : 0}px"
									aria-label={m.tl_node_drag({ title: label(it.item), date: dayMonth(dates[s.i] ?? today), time: fmtMinutes(s.minutes) })}
									onpointerdown={(e) => down(e, it, s)}
									onpointermove={dragMove}
									onpointerup={up}
									onpointercancel={cancelDrag}
									onkeydown={(e) => key(e, it, s)}
									onclick={(e) => click(e, it, s)}
								></button>
							{/each}
							<button type="button" class="term" class:exam={data.isExam(it.item.id)} class:in={it.dueIdx >= it.start && it.dueIdx <= it.last} class:drag={dueDrag?.id === it.item.id} aria-label={m.tl_due_aria({ title: label(it.item), date: dayMonth(it.due) })} onpointerdown={(e) => dueDown(e, it)} onkeydown={(e) => dueKey(e, it)}></button>
							<span class="tlabel num">{shortWeekday(it.due)} {parseDay(it.due).getDate()}</span>
						</div>
					{/each}
				{/each}

				<div class="virt-pad" style:height="{pad[1]}px" aria-hidden="true"></div>

				{#each dates as d, i (d)}
					{#if offDays.has(d)}<i class="offcol" style="--i: {i}" aria-hidden="true"></i>{/if}
				{/each}
			</div>
		</div>
	{/if}

	<div bind:this={bpop} popover class="daypop barpop" style:left="{barAt.x}px" style:top="{barAt.y}px" aria-label={selLine ? label(selLine.item) : ''} ontoggle={(e) => e.newState === 'closed' && !bpop?.matches(':popover-open') && (sel = null)}>
		{#if selLine}
			<div class="dh">
				<b>{label(selLine.item)}</b>
				<span class="num">{fmtMinutes(barDays.reduce((n, d) => n + d.tasks.reduce((k, t) => k + t.minutes, 0), 0))}</span>
			</div>
			{#if selLine.blocked}
				<p class="tie"><b>{m.tl_reqs()}</b> {blockers(selLine.item.id).map((id) => data.nameOf(id)).join(', ')}</p>
			{/if}
			{#if heldUp.length}
				<p class="tie"><b>{m.tl_bar_holds()}</b> {heldUp.map((id) => data.nameOf(id)).join(', ')}</p>
			{/if}
			{#each barDays as d (d.i)}
				{@const here = selLine}
				<div class="grp"><b>{dayMonth(addDays(today, d.i))}</b> <ProjectTag project={data.projectById.get(here.item.project_id ?? '')} /></div>
				<ul>
					{#each d.tasks as t (t.id)}
						<li class="peel" onpointerdown={(e) => peelDown(e, t, here, d.i)}>
							<div class="dm">
								<span class="grip" aria-hidden="true">⋮⋮</span>
								<span class="nm">{data.itemById.get(t.id) ? label(data.itemById.get(t.id)!) : ''}</span>
								<span class="num">{fmtMinutes(t.minutes)}</span>
							</div>
						</li>
					{/each}
				</ul>
			{/each}
		{/if}
	</div>
	<div bind:this={npop} popover class="daypop nodepop" style:left="{nodeAt.x}px" style:top="{nodeAt.y}px" aria-label={nodeOf ? `${label(nodeOf.it.item)}, ${dayMonth(addDays(today, nodeOf.i))}` : ''}>
		{#if nodeOf}
			{@const here = nodeOf}
			<div class="dh">
				<b>{label(here.it.item)} · {dayMonth(addDays(today, here.i))}</b>
				<span class="num">{fmtMinutes(nodeTasks.reduce((n, t) => n + t.minutes, 0))}</span>
			</div>
			<ul>
				{#each nodeTasks as t (t.id)}
					{@const item = data.itemById.get(t.id)}
					<li class="peel" onpointerdown={(e) => peelDown(e, t, here.it, here.i)}>
						<div class="dm">
							<span class="grip" aria-hidden="true">⋮⋮</span>
							<span class="nm">{item ? label(item) : ''}</span>
							<span class="num">{fmtMinutes(t.minutes)}</span>
						</div>
						<div class="da">
							<Tooltip text={m.tl_day_earlier({ title: item?.title ?? '' })}><button class="btn btn-ghost icon-btn" aria-label={m.tl_day_earlier({ title: item?.title ?? '' })} disabled={addDays(today, here.i) <= today} onclick={() => laterBy(t.id, addDays(today, here.i), t.minutes, t.pinned, -1)}><Icon name="left" size={14} /></button></Tooltip>
							<Tooltip text={m.tl_day_later({ title: item?.title ?? '' })}><button class="btn btn-ghost icon-btn" aria-label={m.tl_day_later({ title: item?.title ?? '' })} onclick={() => laterBy(t.id, addDays(today, here.i), t.minutes, t.pinned, 1)}><Icon name="right" size={14} /></button></Tooltip>
						</div>
					</li>
				{/each}
			</ul>
			{#if nodeTasks.length === 1}<p class="note">{m.tl_node_only()}</p>{/if}
		{/if}
	</div>
	<div bind:this={pop} popover class="daypop" style:left="{popAt.x}px" style:top="{popAt.y}px" aria-label={popPlan ? `${shortWeekday(popPlan.date)} ${dayMonth(popPlan.date)}` : ''}>
		{#if popPlan}
			<div class="dh">
				<b>{shortWeekday(popPlan.date)} {dayMonth(popPlan.date)}</b>
				<span class="num">{m.tl_day_used({ used: fmtMinutes(popPlan.used), capacity: fmtMinutes(popPlan.capacity) })}</span>
			</div>
			{#each dayGroups as [pid, chunks] (pid)}
				<div class="grp"><ProjectTag project={data.projectById.get(pid)} /></div>
				<ul>
					{#each chunks as c (c.item_id + c.pinned)}
						{@const item = data.itemById.get(c.item_id)}
						{@const route = routeOf(c.item_id)}
						<li class:peel={!!route} onpointerdown={(e) => route && popDay !== null && peelDown(e, { id: c.item_id, minutes: c.minutes, pinned: c.pinned }, route, popDay)}>
							<div class="dm">
								<button
									class="edit-link"
									onclick={() => {
										closePop();
										ui.editing = c.item_id;
									}}>{item ? label(item) : ''}</button
								>
								<span class="num">{fmtMinutes(c.minutes)}</span>
							</div>
							<div class="da">
								{#if !c.pinned}
									<Tooltip text={m.today_skip_title()}><button class="btn btn-ghost icon-btn" aria-label={m.tl_day_skip({ title: item?.title ?? '' })} onclick={() => skipOn(c.item_id, popPlan.date)}><Icon name="x" size={14} /></button></Tooltip>
								{/if}
								<Tooltip text={m.tl_day_earlier({ title: item?.title ?? '' })}><button class="btn btn-ghost icon-btn" aria-label={m.tl_day_earlier({ title: item?.title ?? '' })} disabled={popPlan.date <= today} onclick={() => laterBy(c.item_id, popPlan.date, c.minutes, c.pinned, -1)}><Icon name="left" size={14} /></button></Tooltip>
								<Tooltip text={m.tl_day_later({ title: item?.title ?? '' })}><button class="btn btn-ghost icon-btn" aria-label={m.tl_day_later({ title: item?.title ?? '' })} onclick={() => laterBy(c.item_id, popPlan.date, c.minutes, c.pinned, 1)}><Icon name="right" size={14} /></button></Tooltip>
							</div>
						</li>
					{/each}
				</ul>
			{:else}
				<ul><li class="none">{m.tl_day_empty()}</li></ul>
			{/each}
		{/if}
	</div>
</div>

<svelte:window onkeydown={pageKey} />
{#if replan}
	<div class="replan" role="group" aria-label={m.tl_replan_title({ title: replan.title })} tabindex="-1" use:focusIn>
		<p class="rp-h">{m.tl_replan_title({ title: replan.title })}</p>
		<div class="seg" role="radiogroup" aria-label={m.tl_replan_how()}>
			<label class:on={replanHow === 'overlap'}><input type="radio" bind:group={replanHow} value="overlap" />{m.tl_replan_overlap()}</label>
			<label class:on={replanHow === 'all'}><input type="radio" bind:group={replanHow} value="all" />{m.tl_replan_all()}</label>
		</div>
		<div class="rp-b">
			<Tooltip text={m.tl_replan_undo()}><button class="btn btn-ghost icon-btn" aria-label={m.tl_replan_undo()} onclick={replanUndo}><Icon name="left" size={14} /></button></Tooltip>
			<button class="btn btn-ghost" onclick={() => (replan = null)}>{m.tl_replan_no()}</button>
			<button class="btn btn-primary" onclick={replanNow}>{m.tl_replan_yes()}</button>
		</div>
	</div>
{/if}

<style>

	.scroller {
		padding: 0;
		overflow-x: auto;
		overscroll-behavior-x: contain;
		margin: 0 -16px;
		border-radius: 0;
		border-left: 0;
		border-right: 0;
	}

	/* Phones: one column; each label is a full-width line above its route, sticky to the left
	   edge while the chart scrolls, so routes get the whole width. */
	.tl {
		--day: 34px;
		--label: 0px;
		position: relative;
		display: grid;
		grid-template-columns: calc(var(--day) * var(--days));
		width: max-content;
	}
	/* One bordered cell per day, as real boxes: a border always paints at least one device pixel,
	   where a 1px gradient stripe at a fractional display scale drops some days' lines. */
	.daygrid {
		position: absolute;
		top: 0;
		bottom: 0;
		left: var(--label);
		width: calc(var(--day) * var(--days));
		display: grid;
		grid-template-columns: repeat(var(--days), var(--day));
		pointer-events: none;
	}
	.daygrid i {
		box-sizing: border-box;
		border-right: 1px solid var(--line);
	}
	/* in a week view everything in a route sits after the days of the week that have gone */
	.tl .track > :global(*) {
		margin-left: calc(var(--day) * var(--o));
	}
	.tl.weekly .track {
		overflow: hidden;
	}
	.daygrid i.past {
		background: color-mix(in srgb, var(--line) 30%, transparent);
	}
	.day:disabled {
		cursor: default;
		opacity: 0.55;
	}
	/* how full each day already is, under its name (week views) */
	.day .load {
		display: block;
		align-self: stretch;
		height: 4px;
		margin: 4px 8px 0;
		border-radius: 2px;
		background: var(--line);
		overflow: hidden;
	}
	.day .load i {
		display: block;
		height: 100%;
		border-radius: 2px;
		background: var(--accent);
	}
	.day .load i.full {
		background: var(--warn);
	}
	.page-tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}
	/* the segmented controls and the sort sit on one line, the same height */
	.views,
	.sortbox {
		height: 36px;
		box-sizing: border-box;
	}
	.sortbox {
		display: inline-flex;
		align-items: center;
		border: 1px solid var(--line);
		border-radius: 9px;
	}
	.sortbox :global(.sel) {
		width: auto;
		min-height: 0;
		height: 100%;
		border: 0;
		background: none;
		font-size: 13px;
		padding: 0 30px 0 11px;
	}
	.sortbox small {
		font-size: inherit;
		color: var(--muted);
	}
	.resort {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		height: 100%;
		padding: 0 10px 0 8px;
		border: 0;
		border-left: 1px solid var(--line);
		background: none;
		color: var(--accent-text);
		font: inherit;
		font-size: 13px;
		cursor: pointer;
	}
	.resort small {
		color: inherit;
	}
	.resort:focus-visible {
		outline: 2px solid var(--accent-text);
		outline-offset: -2px;
	}
	.views {
		display: inline-flex;
		gap: 2px;
		padding: 3px;
		border: 1px solid var(--line);
		border-radius: 9px;
	}
	.views button {
		font: inherit;
		font-size: 13px;
		color: var(--muted);
		background: none;
		border: 0;
		border-radius: 7px;
		padding: 4px 11px;
		cursor: pointer;
	}
	.views button[aria-pressed='true'] {
		background: var(--raised);
		color: var(--text);
	}
	.views button:focus-visible {
		outline: 2px solid var(--accent-text);
		outline-offset: 1px;
	}
	.daygrid i.now {
		background: var(--accent-wash);
	}
	.tl .corner,
	.tl .project-gap {
		display: none;
	}
	.tl .label,
	.tl .project-label {
		position: sticky;
		left: 0;
		z-index: 2;
		width: 100vw;
		max-width: 100%;
		box-sizing: border-box;
		min-width: 0;
	}
	.tl .label {
		padding: 8px 16px 0;
	}
	.tl .project-label {
		padding: 18px 16px 2px;
	}
	.scale {
		position: sticky;
		top: 0;
		z-index: 3;
		display: grid;
		grid-template-columns: repeat(var(--days), var(--day));
		background: var(--surface);
		border-bottom: 1px solid var(--line);
	}
	.day {
		border: 0;
		background: none;
		font: inherit;
		cursor: pointer;
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 22px 0 8px;
		font-size: 11px;
		line-height: 1.2;
		color: var(--faint);
	}
	.day.we {
		background: color-mix(in srgb, var(--raised) 60%, transparent);
	}
	.day.now {
		background: var(--accent-wash);
		color: var(--accent-text);
	}
	.mon {
		position: absolute;
		top: 5px;
		left: 6px;
		font-size: 11px;
		font-weight: 600;
		color: var(--muted);
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}
	.dn {
		font-size: 13px;
		font-weight: 500;
		color: var(--muted);
	}
	.now .dn {
		color: var(--accent-text);
		font-weight: 600;
	}
	.day.off .dn {
		color: var(--faint);
		text-decoration: line-through;
	}

	.project-label :global(.tag) {
		color: var(--text);
		font-size: 12.5px;
		font-weight: 600;
	}
	/* the project header is a button: click to fold the project down to its dominating branch */
	.project-toggle {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-width: 0;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.project-toggle:focus-visible {
		outline: 2px solid var(--accent-text);
		outline-offset: 4px;
		border-radius: 4px;
	}
	.chev {
		display: grid;
		flex: none;
		color: var(--faint);
		transition:
			rotate 0.2s var(--ease-out-expo),
			color 0.15s ease-out;
	}
	.chev.open {
		rotate: 90deg;
	}
	.project-toggle:hover .chev {
		color: var(--text);
	}
	.today {
		flex: none;
		padding: 0 7px;
		border-radius: 8px;
		background: var(--accent-wash);
		color: var(--accent-text);
		font-size: 11.5px;
		font-weight: 600;
		white-space: nowrap;
	}
	.more {
		flex: 0 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		font-size: 11.5px;
		color: var(--faint);
		white-space: nowrap;
	}
	.t {
		margin: 0;
		font-size: 13.5px;
		font-weight: 500;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.m {
		margin: 1px 0 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0 8px;
		font-size: 12px;
		color: var(--muted);
	}
	.kind {
		text-transform: capitalize;
	}
	.late,
	.short {
		color: var(--danger);
		font-weight: 500;
	}

	.tl .track {
		position: relative;
		min-height: 34px;
	}
	.line,
	.st,
	.term,
	.over,
	.tlabel {
		z-index: 1;
	}
	/* the route: drawn left to right once, then re-planned in place */
	.line {
		position: absolute;
		top: 50%;
		left: calc(var(--day) * (var(--s) + 0.5));
		width: calc(var(--day) * (var(--l) - var(--s)));
		height: 8px;
		margin-top: -4px;
		border-radius: 4px;
		background: var(--c);
		transform-origin: left;
		transition:
			left 0.5s var(--ease-out-expo),
			width 0.5s var(--ease-out-expo);
	}
	/* routes draw in on the session's first screen only */
	.intro .line {
		animation: draw 0.9s var(--ease-out-expo) both;
		animation-delay: calc(min(var(--row), 20) * 50ms); /* a long chart: the stagger stops at the first screenful */
	}
	.intro .st {
		animation: pop 0.5s var(--ease-out-expo) both;
		animation-delay: calc(min(var(--row), 20) * 50ms + 0.3s);
	}
	@keyframes draw {
		from {
			transform: scaleX(0);
		}
	}
	.st,
	.term {
		position: absolute;
		top: 50%;
		border-radius: 50%;
		background: var(--surface);
		transform: translate(-50%, -50%);
		box-sizing: border-box;
		transition: left 0.5s var(--ease-out-expo);
	}
	.st {
		left: calc(var(--day) * (var(--i) + 0.5));
		width: calc(16px + var(--m) / 180 * 8px);
		height: calc(16px + var(--m) / 180 * 8px);
		border: 2px solid var(--c);
		/* above the deadline ring: work often lands on the due day, and a node under the ring can't be clicked or dragged */
		z-index: 2;
	}
	/* the expected date: a small filled dot, under the line while it falls inside the work, on it past the last node (a dotted tail leads there) */
	.term {
		left: calc(var(--day) * (var(--e) + 0.5));
		width: 8px;
		height: 8px;
		background: var(--c);
		border: 0;
		padding: 0;
		cursor: ew-resize;
		touch-action: none;
	}
	/* a bigger target than the dot, so it can be grabbed */
	.term::after {
		content: '';
		position: absolute;
		inset: -7px;
	}
	.term.drag {
		transition: none;
	}
	.term.in {
		top: calc(50% + 17px);
	}
	.term.exam {
		outline: 2px solid var(--c);
		outline-offset: 2px;
	}
	.tail {
		position: absolute;
		top: 50%;
		left: calc(var(--day) * (var(--l) + 0.5));
		width: calc(var(--day) * max(0, var(--e) - var(--l)));
		margin-top: -1px;
		border-top: 2px dotted color-mix(in srgb, var(--c) 70%, transparent);
		pointer-events: none;
	}
	/* waiting: grey up to the middle of the day what it waits on ends, then its own colour hatched up to its first node */
	.wait {
		position: absolute;
		top: 50%;
		left: 0;
		width: calc(var(--day) * (min(var(--w), var(--s)) + 0.5));
		height: 12px;
		margin-top: -6px;
		border-radius: 3px;
		border: 1px solid var(--line-strong);
		background: repeating-linear-gradient(135deg, transparent 0 3px, color-mix(in srgb, var(--muted) 45%, transparent) 3px 4.5px);
		box-sizing: border-box;
		pointer-events: none;
	}
	/* the days a dependent already works inside what it waits on: its own colour, so it reads as "pushed over", not "not done yet" */
	/* work planned inside what it waits on: that part of the route fades, its nodes are dashed, and a red tick marks where
	   the requirement ends (solid from there) */
	.track.early .line {
		background: linear-gradient(90deg, color-mix(in srgb, var(--c) 35%, transparent) 0 calc(var(--day) * (var(--w) - var(--s))), var(--c) 0);
	}
	.st.early {
		border-style: dashed;
		opacity: 0.75;
	}
	.tick {
		position: absolute;
		top: 50%;
		left: calc(var(--day) * (var(--w) + 0.5));
		width: 2px;
		height: 18px;
		margin: -9px 0 0 -1px;
		border-radius: 1px;
		background: var(--danger);
		pointer-events: none;
		z-index: 1;
	}
	.wait.own {
		left: calc(var(--day) * (var(--w) + 0.5));
		width: calc(var(--day) * max(0, var(--s) - var(--w)));
		border-color: color-mix(in srgb, var(--c) 70%, transparent);
		background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--c) 55%, transparent) 0 2px, transparent 2px 6px);
	}
	@keyframes pop {
		from {
			transform: translate(-50%, -50%) scale(0);
		}
	}
	.tlabel {
		position: absolute;
		top: 50%;
		left: calc(var(--day) * (var(--e) + 0.5) + 14px);
		transform: translateY(-50%);
		font-size: 11.5px;
		font-weight: 500;
		color: var(--muted);
		white-space: nowrap;
	}
	/* work that can't fit before the deadline: hatched, so it reads without colour */
	/* said while it is pulled past what it waits on: where it will land, and why */
	.heldby {
		position: absolute;
		top: calc(50% - 30px);
		left: calc(var(--day) * (var(--k) + 0.5));
		translate: -50% 0;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px 7px;
		font-size: 11.5px;
		font-weight: 600;
		white-space: nowrap;
		color: var(--danger, #b3261e);
		background: var(--surface);
		border: 1px solid color-mix(in srgb, var(--danger, #b3261e) 55%, transparent);
		border-radius: 999px;
		pointer-events: none;
		z-index: 3;
	}
	.over {
		position: absolute;
		top: 50%;
		left: calc(var(--day) * (var(--e) - 0.6));
		width: calc(var(--day) * 1.1);
		height: 12px;
		margin-top: -6px;
		border-radius: 6px;
		background: var(--hatch-danger), var(--surface);
		box-shadow: inset 0 0 0 1px var(--danger);
	}
	/* days off: hatched columns */
	/* under the rows: when it comes near, more rows come in */
	.virt-pad {
		grid-column: 1 / -1;
	}
	.offcol {
		position: absolute;
		top: 0;
		bottom: 0;
		left: calc(var(--label) + var(--day) * var(--i));
		width: var(--day);
		background: var(--hatch-faint);
		opacity: 0.6;
		pointer-events: none;
	}

	.empty {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.empty p {
		margin: 0;
		font-weight: 500;
	}

	@media (min-width: 900px) {
		.scroller {
			margin: 0;
			border-radius: 12px;
			border: 1px solid var(--line);
		}
		.tl {
			--day: 42px;
			--label: 240px;
			grid-template-columns: var(--label) calc(var(--day) * var(--days));
		}
		.tl .corner,
		.tl .project-gap {
			display: block;
		}
		.corner {
			position: sticky;
			left: 0;
			top: 0;
			z-index: 4;
			background: var(--surface);
			border-right: 1px solid var(--line);
			border-bottom: 1px solid var(--line);
		}
		.tl .label,
		.tl .project-label {
			width: auto;
			max-width: none;
			background: var(--surface);
			border-right: 1px solid var(--line);
		}
		.tl .label {
			padding: 8px 12px 8px 16px;
		}
		.tl .project-label {
			padding: 16px 12px 4px 16px;
		}
		.tl .track {
			min-height: 50px;
		}
		/* the page is exactly the screen and the chart fills what the heading leaves: it scrolls both ways, so its
		   day header and project headers stick inside it as it scrolls down (as on the board) */
		.tl-page {
			height: 100dvh;
			box-sizing: border-box;
		}
		:global(body main:has(.tl-page)) {
			padding-bottom: 0;
		}
		.scroller {
			flex: 1;
			min-height: 0;
			overflow: auto;
			overscroll-behavior: contain;
		}
		/* the background can be held and dragged to move around the chart */
		.tl .track {
			cursor: grab;
		}
		.scroller:global(.panning),
		.scroller:global(.panning) * {
			cursor: grabbing;
			user-select: none;
		}
		.scale {
			z-index: 6;
		}
		.corner {
			z-index: 7;
		}
		.tl .project-label,
		.tl .project-gap {
			position: sticky;
			top: var(--scale-h);
			background: var(--surface);
		}
		.tl .project-label {
			z-index: 5;
		}
		.tl .project-gap {
			z-index: 4;
		}
	}

	/* ---- draggable nodes, the day popover, the lock ---- */
	/* the lock sits in the row's label: red, hover or click for what it waits on */
	/* what a route waits on: a red chip on its own line, the lock, the first name and how many more; the list is its tooltip */
	.w {
		margin: 3px 0 1px;
		min-width: 0;
	}
	.wlock {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 5px;
		max-width: 100%;
		height: 22px;
		padding: 0 8px;
		border: 1px solid color-mix(in srgb, var(--danger) 40%, transparent);
		border-radius: 999px;
		background: var(--danger-wash);
		color: var(--danger);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	.wlock .wn {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.wlock :global(svg) {
		flex: none;
	}
	.wlock::before {
		content: '';
		position: absolute;
		inset: -6px;
	}
	.wlock.on {
		background: var(--danger);
		color: var(--bg);
	}
	.wlock:focus-visible {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	/* what it waits on, met or not (inside the shared tooltip) */
	.rq-h {
		display: block;
		margin-bottom: 4px;
		font-size: 11.5px;
		font-weight: 600;
	}
	.rq {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.rq li {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 2px 0;
	}
	.rq li span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.rq li em {
		margin-left: auto;
		padding-left: 8px;
		font-style: normal;
		white-space: nowrap;
		opacity: 0.7;
	}
	.rq li.met span {
		text-decoration: line-through;
		opacity: 0.7;
	}
	.heldby {
		margin-left: 6px;
		color: var(--faint);
		font-size: 11.5px;
		white-space: nowrap;
	}
	/* a lock is lit: the bar it waits on gets a ring, and the node where that work ends is marked; nothing else changes */
	/* the bar is a handle: drag it to move everything, click it to select */
	.line {
		translate: var(--bar); /* unset: none, so a resting node makes no layer of its own */
		cursor: pointer;
	}
	.line::before {
		content: '';
		position: absolute;
		inset: -9px 0;
	}
	.line.sel {
		box-shadow:
			0 0 0 2px var(--surface),
			0 0 0 4px var(--c);
	}
	.track.dim .line,
	.track.dim .st {
		opacity: 0.3;
	}
	.track:global(.springbar) .st,
	.track:global(.springbar) .line {
		transition:
			translate 0.45s cubic-bezier(0.34, 1.56, 0.64, 1),
			left 0.5s var(--ease-out-expo);
	}
	.track:global(.nobar) .st,
	.track:global(.nobar) .line {
		transition: none;
	}
	.tie {
		margin: 0 4px 4px;
		color: var(--muted);
		font-size: 12.5px;
	}
	.line.tied {
		box-shadow:
			0 0 0 2px var(--surface),
			0 0 0 4px color-mix(in srgb, var(--c) 55%, transparent);
	}
	button.st.req {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	.tl .label,
	.tl .track {
		transition: opacity 0.15s ease-out;
		/* No content-visibility here: only the lines near the view are built (see `win`), so few are off screen, and the browser's per-row visibility check on every scrolled frame cost more than it saved
		   (scripts/perf/bench.mjs, 1200 items: scroll blocking time down by most of what was left). */
	}
	.label.sub {
		padding-left: 32px;
	}
	.tl .track.sub .line {
		height: 3px;
		margin-top: -1.5px;
	}

	/* nodes are buttons now: click for the day, drag to a later one */
	button.st {
		padding: 0;
		margin: 0;
		font: inherit;
		cursor: pointer;
		touch-action: none;
		transform: translate(calc(-50% + var(--dx, 0px)), -50%);
		translate: var(--bar); /* unset: none, so a resting node makes no layer of its own */
	}
	button.st::before {
		content: '';
		position: absolute;
		inset: -9px; /* a thumb-sized target around a small dot */
	}
	button.st.pin {
		background: var(--c);
	}
	button.st:focus-visible {
		outline: 2px solid var(--accent-text);
		outline-offset: 3px;
	}
	button.st.spring {
		transition:
			left 0.5s var(--ease-out-expo),
			transform 0.45s cubic-bezier(0.34, 1.56, 0.64, 1);
	}
	@media (prefers-reduced-motion: reduce) {
		button.st.spring {
			transition: none;
		}
	}
	button.st.dragging {
		z-index: 5;
		transition: none;
		box-shadow: 0 2px 10px rgb(0 0 0 / 0.35);
	}

	.daypop {
		position: fixed;
		inset: auto;
		margin: 0;
		width: min(320px, calc(100vw - 16px));
		padding: 10px;
		border: 1px solid var(--line-strong);
		border-radius: 12px;
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-pop);
	}
	.dh {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		padding: 2px 4px 8px;
		font-size: 13px;
	}
	.dh span {
		color: var(--muted);
	}
	.daypop ul {
		list-style: none;
		margin: 0;
		padding: 0;
		max-height: 260px;
		overflow: auto;
	}
	.daypop li {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 8px 4px;
		border-top: 1px solid var(--line);
	}
	.dm,
	.da {
		display: flex;
		align-items: center;
		gap: 8px;
		justify-content: space-between;
		min-width: 0;
	}
	.dm .edit-link {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 13.5px;
		font-weight: 500;
	}
	.da :global(.tag) {
		margin-right: auto;
		font-size: 12px;
		color: var(--muted);
	}
	.da .icon-btn {
		width: 28px;
		height: 28px;
	}
	.daypop .grp {
		padding: 8px 4px 0;
	}
	.daypop .grp + ul li:first-child {
		border-top: 0;
	}
	.daypop li.peel {
		cursor: pointer;
		touch-action: none;
	}
	.daypop li.peel:hover {
		background: var(--raised);
		border-radius: 8px;
	}
	.grip {
		color: var(--faint);
		letter-spacing: -2px;
		font-size: 11px;
	}
	.nodepop .nm {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 13.5px;
		font-weight: 500;
	}
	.nodepop .da {
		justify-content: flex-end;
	}
	.note {
		margin: 4px 4px 0;
		color: var(--faint);
		font-size: 11.5px;
	}
	/* the wax takes the route's nodes' place while it runs, so nothing is drawn twice */
	.track:global(.lava) .st {
		visibility: hidden;
		transition: none;
	}
	:global(svg.lava) {
		position: absolute;
		left: 0;
		top: 0;
		z-index: 4;
		overflow: visible;
		pointer-events: none;
	}
	.daypop li.none {
		color: var(--muted);
		font-size: 13px;
	}
	.replan {
		position: fixed;
		left: 50%;
		bottom: 24px;
		translate: -50% 0;
		z-index: 40;
		display: grid;
		gap: 10px;
		padding: 14px;
		max-width: min(440px, calc(100vw - 32px));
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: 12px;
		box-shadow: 0 8px 28px rgb(0 0 0 / 0.18);
	}
	.rp-h {
		margin: 0;
		font-size: 13.5px;
		font-weight: 600;
	}
	.seg {
		display: grid;
		grid-auto-flow: column;
		border: 1px solid var(--line-strong);
		border-radius: 8px;
		overflow: hidden;
	}
	.seg label {
		padding: 7px 10px;
		font-size: 12.5px;
		cursor: pointer;
	}
	.seg label + label {
		border-left: 1px solid var(--line-strong);
	}
	.seg label.on {
		background: color-mix(in srgb, var(--accent) 16%, transparent);
		font-weight: 600;
	}
	.seg label:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.seg input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.rp-b {
		display: flex;
		gap: 6px;
		justify-content: flex-end;
	}
</style>
