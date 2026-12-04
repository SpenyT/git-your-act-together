<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { filters } from '#lib/state/filters.svelte.js';
	import { act } from '#lib/state/ui.svelte.js';
	import { typing } from '#lib/shortcuts.js';
	import { dayMonth, localDate } from '#lib/date.js';
	import type { Row } from '#lib/supabase.js';
	import FilterChips from '#lib/components/FilterChips.svelte';
	import CourseTag from '#lib/components/CourseTag.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import TicketPanel, { STATUSES } from '#lib/components/TicketPanel.svelte';

	type Ticket = Row<'items'>;
	type Status = (typeof STATUSES)[number];
	const label = (s: Status) => ({ todo: m.status_todo, doing: m.status_doing, review: m.status_review, done: m.status_done })[s]();

	// ---- What is shown -------------------------------------------------------------------------
	let view = $state<'all' | 'planner' | 'backlog'>('all');
	const VIEWS = [
		['all', m.board_view_all],
		['planner', m.board_view_planner],
		['backlog', m.board_view_backlog]
	] as const;

	/** Highest priority first, then the soonest due date; undated last, then oldest. */
	const order = (a: Ticket, b: Ticket) => a.priority - b.priority || (a.due_at ?? '9').localeCompare(b.due_at ?? '9') || a.created_at.localeCompare(b.created_at);
	/** Subtasks live inside their parent; the board lists the parents. */
	const shown = $derived(data.tickets.filter((t) => !t.parent_id && filters.visible(t.course_id)));
	const cell = (s: Status, planned: boolean) => shown.filter((t) => t.status === s && !!t.due_at === planned).sort(order);
	/** The cards of each column, top to bottom, as j and k walk them. */
	const column = (s: Status) => [...(view === 'backlog' ? [] : cell(s, true)), ...(view === 'planner' ? [] : cell(s, false))];
	const cols = $derived(STATUSES.map((s) => ({ s, up: cell(s, true), down: cell(s, false), all: column(s) })));
	const wontFit = $derived(new Set(data.plan.overloaded.map((o) => o.item_id)));
	const today = $derived(localDate());

	// ---- Selection and the panel ---------------------------------------------------------------
	let sel = $state<string | null>(null);
	let draft = $state<Status | null>(null);
	let focusDue = $state(false);
	const open = $derived(sel !== null || draft !== null);
	// a ticket deleted elsewhere (or by Delete) closes its panel
	$effect(() => {
		if (sel && !data.ticketById.has(sel)) sel = null;
	});
	const select = (id: string | null, due = false) => ((sel = id), (draft = null), (focusDue = due));
	const startDraft = (s: Status = 'todo') => ((draft = s), (sel = null), (focusDue = false));
	const close = () => ((sel = null), (draft = null), (focusDue = false));

	/** Change a ticket, and offer to take it back. */
	function change(id: string, patch: Record<string, unknown>) {
		const t = data.ticketById.get(id);
		if (!t) return;
		const before: Record<string, unknown> = {};
		const keys = new Set([...Object.keys(patch), ...('status' in patch ? ['done_at'] : [])]);
		for (const k of keys) before[k] = t[k as keyof Ticket];
		const after: Record<string, unknown> = { ...patch };
		if ('status' in patch) after.done_at = patch.status === 'done' ? (t.done_at ?? new Date().toISOString()) : null;
		const what = 'status' in patch ? m.ticket_moved({ title: t.title, status: label(patch.status as Status) }) : t.title;
		void data.updateItem(id, after as Partial<Ticket>);
		act(what, { undo: () => data.updateItem(id, before as Partial<Ticket>), redo: () => data.updateItem(id, after as Partial<Ticket>) });
	}

	// ---- Dragging ------------------------------------------------------------------------------
	let drag = $state<string | null>(null);
	let over = $state<{ s: Status; planned: boolean } | null>(null);
	const dragged = $derived(drag ? data.ticketById.get(drag) : undefined);
	/** What a drop here would mean for the dragged ticket, said where it would land. */
	const hint = (planned: boolean) => (!dragged ? '' : planned && !dragged.due_at ? m.board_drop_up() : !planned && dragged.due_at ? m.board_drop_down() : '');

	function drop(e: DragEvent, s: Status, planned: boolean) {
		e.preventDefault();
		const id = drag;
		drag = over = null;
		const t = id ? data.ticketById.get(id) : undefined;
		if (!t) return;
		const patch: Record<string, unknown> = {};
		if (t.status !== s) patch.status = s;
		if (!planned && t.due_at) patch.due_at = null; // below the line: out of the planner
		if (Object.keys(patch).length) change(t.id, patch);
		// above the line it needs a date: the panel opens on that field
		if (planned && !t.due_at) select(t.id, true);
		else if (!Object.keys(patch).length) select(t.id);
	}

	// ---- Keyboard ------------------------------------------------------------------------------
	let goUntil = 0;
	let prioUntil = 0;
	function onkeydown(e: KeyboardEvent) {
		if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
		const key = e.key.toLowerCase();
		const t = e.target as Element;
		if (typing(t) || t.closest?.('dialog')) {
			// Escape leaves a field and then closes the panel (the field has saved on blur)
			if (e.key === 'Escape' && t.closest?.('.panel')) (t as HTMLElement).blur();
			return;
		}
		// "G" then a letter is the app's go-to; leave the letter to it
		if (Date.now() < goUntil) return void (goUntil = 0); // that key was the app's, and ends the wait
		if (key === 'g') return void (goUntil = Date.now() + 1500);

		const wasPrio = Date.now() < prioUntil;
		prioUntil = 0;
		const cur = sel ? data.ticketById.get(sel) : undefined;
		const ci = cur ? Math.max(0, STATUSES.indexOf(cur.status)) : 0;
		const list = cols[ci]?.all ?? [];
		const at = cur ? list.findIndex((x) => x.id === cur.id) : -1;
		const go = (c: number, i: number) => {
			const next = cols[Math.min(3, Math.max(0, c))].all;
			const pick = next[Math.min(next.length - 1, Math.max(0, i))];
			if (pick) select(pick.id);
		};

		if (e.key === 'Escape') return open ? (e.preventDefault(), close()) : undefined;
		if (key === 'c') startDraft(cur?.status ?? 'todo');
		else if (key === 'j' || e.key === 'ArrowDown') go(ci, cur ? at + 1 : 0);
		else if (key === 'k' || e.key === 'ArrowUp') go(ci, cur ? at - 1 : 0);
		else if (key === 'h' || e.key === 'ArrowLeft') go(ci - 1, Math.max(at, 0));
		else if (key === 'l' || e.key === 'ArrowRight') go(ci + 1, Math.max(at, 0));
		else if (cur && wasPrio && /^[1-4]$/.test(key)) change(cur.id, { priority: Number(key) });
		else if (cur && key === 'p') prioUntil = Date.now() + 1500;
		else if (cur && /^[1-4]$/.test(key)) change(cur.id, { status: STATUSES[Number(key) - 1] });
		else if (cur && key === 'd') select(cur.id, true);
		else return;
		e.preventDefault();
	}
</script>

<svelte:head><title>{m.nav_board()}</title></svelte:head>
<!-- capture phase: C, J, K and the rest mean something else app-wide, and the board takes them first -->
<svelte:window onkeydowncapture={onkeydown} />

<div class="app-page board" style="--page-w: none">
	<header class="page-head">
		<div>
			<h1>{m.nav_board()}</h1>
			<p class="sub num">{m.board_sub({ count: shown.length })}</p>
		</div>
		<button class="btn btn-primary" onclick={() => startDraft()}><Icon name="plus" size={16} />{m.board_new()} <kbd>C</kbd></button>
	</header>

	<div class="bar">
		<FilterChips />
		<span class="sp"></span>
		<div class="seg" role="group" aria-label={m.board_view_label()}>
			{#each VIEWS as [v, name] (v)}
				<button class:on={view === v} aria-pressed={view === v} onclick={() => (view = v)}>{name()}</button>
			{/each}
		</div>
	</div>

	<div class="work" class:open>
		<div class="cols">
			{#each cols as col (col.s)}
				<section class="col" aria-label={label(col.s)}>
					<h2>{label(col.s)} <span class="n num">{col.all.length}</span><span class="sp"></span><button class="add" aria-label={`${m.board_new()}: ${label(col.s)}`} onclick={() => startDraft(col.s)}><Icon name="plus" size={14} /></button></h2>
					{#each [true, false] as planned (planned)}
						{#if view === 'all' || view === (planned ? 'planner' : 'backlog')}
							{#if !planned && view === 'all'}
								<div class="line"><span>{m.board_line()}</span></div>
							{/if}
							<!-- svelte-ignore a11y_no_static_element_interactions -->
							<div
								class="zone"
								class:up={planned}
								class:over={over?.s === col.s && over.planned === planned && !!drag}
								ondragover={(e) => {
									if (!drag) return;
									e.preventDefault();
									over = { s: col.s, planned };
								}}
								ondragleave={(e) => !(e.currentTarget as Element).contains(e.relatedTarget as Node) && (over = null)}
								ondrop={(e) => drop(e, col.s, planned)}
							>
								{#each planned ? col.up : col.down as t (t.id)}
									{@const course = data.courseById.get(t.course_id)}
									<div
										class="tk"
										class:sel={sel === t.id}
										class:backlog={!t.due_at}
										class:done={t.status === 'done'}
										class:wf={wontFit.has(t.id)}
										role="button"
										tabindex="0"
										draggable="true"
										aria-pressed={sel === t.id}
										ondragstart={(e) => {
											drag = t.id;
											e.dataTransfer?.setData('text/plain', t.title);
											if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
										}}
										ondragend={() => (drag = over = null)}
										onclick={() => select(t.id)}
										onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), select(t.id))}
									>
										<span class="t">{t.title}</span>
										<span class="meta">
											<span class="p p{t.priority}">P{t.priority}</span>
											<CourseTag {course} />
											{#each t.labels.slice(0, 2) as l (l)}<span class="lb">{l}</span>{/each}
											<span class="sp"></span>
											{#if t.due_at}<span class="due num" class:late={t.status !== 'done' && localDate(t.due_at) < today}>{dayMonth(localDate(t.due_at))}</span>{/if}
										</span>
									</div>
								{/each}
								{#if over?.s === col.s && over.planned === planned && hint(planned)}<p class="drop">{hint(planned)}</p>{/if}
							</div>
						{/if}
					{/each}
				</section>
			{/each}
		</div>

		{#if open}
			<div class="side">
				<TicketPanel id={sel} status={draft ?? 'todo'} {focusDue} onclose={close} oncreated={(id) => select(id)} onchange={change} />
			</div>
		{/if}
	</div>

	{#if !shown.length}<p class="empty">{m.board_empty()}</p>{/if}
</div>

<style>
	.bar {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.sp {
		flex: 1;
	}
	.seg {
		display: inline-flex;
		border: 1px solid var(--line);
		border-radius: 10px;
		padding: 3px;
		background: var(--surface);
		gap: 2px;
	}
	.seg button {
		height: 26px;
		padding: 0 12px;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 13px;
		transition: background-color 0.15s ease-out;
	}
	.seg button:hover {
		background: var(--hover);
	}
	.seg button.on {
		background: var(--raised);
		color: var(--text);
	}
	kbd {
		font: 600 11px var(--font-sans);
		border: 1px solid color-mix(in srgb, var(--on-accent) 35%, transparent);
		border-radius: 4px;
		padding: 0 5px;
		line-height: 16px;
	}

	.work {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 12px;
		min-height: 0;
	}
	.cols {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(170px, 1fr);
		gap: 8px;
		overflow-x: auto;
		min-width: 0;
		align-items: stretch;
	}
	.col {
		display: flex;
		flex-direction: column;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 12px;
		min-height: 420px;
	}
	.col h2 {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0;
		padding: 12px 12px 8px 14px;
		font-size: 14px;
		font-weight: 600;
	}
	.n {
		color: var(--faint);
		font-weight: 500;
	}
	.add {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: var(--faint);
	}
	.add:hover {
		background: var(--hover);
		color: var(--text);
	}
	.zone {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 4px 10px 10px;
		min-height: 64px;
		border-radius: 10px;
		margin: 0 4px;
	}
	.zone.up {
		flex: 1.25;
	}
	.zone:not(.up) {
		flex: 1;
	}
	.zone.over {
		outline: 1.5px dashed var(--accent-text);
		outline-offset: -2px;
		background: var(--accent-wash);
	}
	.drop {
		margin: 0;
		color: var(--accent-text);
		font-size: 12px;
		font-weight: 500;
	}
	.line {
		position: relative;
		margin: 4px 0 6px;
		border-top: 1px solid var(--line-strong);
	}
	.line span {
		position: absolute;
		left: 14px;
		top: -9px;
		padding: 0 6px;
		background: var(--surface);
		color: var(--faint);
		font-size: 11px;
		font-weight: 500;
		white-space: nowrap;
	}

	.tk {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 7px;
		padding: 10px 11px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--raised);
		cursor: grab;
		transition:
			background-color 0.15s ease-out,
			border-color 0.15s ease-out;
	}
	.tk:hover {
		background: var(--hover);
	}
	.tk:active {
		cursor: grabbing;
	}
	.tk.sel {
		outline: 2px solid var(--accent-text);
		outline-offset: 1px;
	}
	.tk.backlog {
		background: transparent;
		border-style: dashed;
		border-color: var(--line-strong);
	}
	.tk.backlog:hover {
		background: var(--hover);
	}
	.tk.done .t {
		color: var(--faint);
		text-decoration: line-through;
	}
	.tk.wf::before {
		content: '';
		position: absolute;
		left: -1px;
		top: 8px;
		bottom: 8px;
		width: 4px;
		border-radius: 2px;
		background: var(--hatch-danger);
	}
	.t {
		font-weight: 500;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		color: var(--muted);
		font-size: 12px;
	}
	.p {
		padding: 0 5px;
		border: 1px solid var(--control-line);
		border-radius: 4px;
		font-size: 11px;
		font-weight: 600;
		line-height: 16px;
		color: var(--muted);
	}
	.p1 {
		color: var(--danger);
		border-color: color-mix(in srgb, var(--danger) 50%, transparent);
		background: var(--danger-wash);
	}
	.p2 {
		color: var(--warn);
		border-color: color-mix(in srgb, var(--warn) 45%, transparent);
	}
	.lb {
		padding: 0 7px;
		border: 1px solid var(--line);
		border-radius: 999px;
		color: var(--muted);
		font-size: 11px;
		line-height: 16px;
	}
	.due {
		color: var(--text);
	}
	.due.late {
		color: var(--danger);
	}
	.empty {
		margin: 0;
		color: var(--muted);
	}

	/* the panel docks beside the columns on a wide screen, and covers the page on a narrow one */
	.side {
		position: fixed;
		inset: 0;
		z-index: 30;
		display: flex;
		padding: 12px;
		background: var(--overlay);
	}
	.side :global(.panel) {
		flex: 1;
	}
	@media (min-width: 900px) {
		/* the columns fill what is left of the screen below the heading and filters */
		.work {
			height: calc(100dvh - 225px);
			min-height: 520px;
		}
		.work.open {
			grid-template-columns: minmax(0, 1fr) 400px;
		}
		.cols {
			min-height: 0;
		}
		.side {
			position: static;
			inset: auto;
			padding: 0;
			background: none;
			min-height: 0;
			z-index: auto;
		}
	}
</style>
