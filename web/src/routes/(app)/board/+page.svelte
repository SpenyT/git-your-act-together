<script lang="ts">
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { filters } from '#lib/state/filters.svelte.js';
	import { act, ui } from '#lib/state/ui.svelte.js';
	import { board, saveBoard } from '#lib/state/board-prefs.svelte.js';
	import { keyOff, typing } from '#lib/shortcuts.js';
	import { escapeTip } from '#lib/tooltip.js';
	import Tooltip from '#lib/components/Tooltip.svelte';
	import { addDays } from '#lib/date.js';
	import { nearEnd } from '#lib/near-end.js';
	import { canWaitOn, comparator, DEFAULT_DRAFT, groupByProject, matches, SORTS, take, type Group, type Draft, type Sort } from '#lib/board.js';
	import type { Row } from '#lib/supabase.js';
	import FilterChips from '#lib/components/FilterChips.svelte';
	import ProjectTag from '#lib/components/ProjectTag.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Select from '#lib/components/Select.svelte';
	import ProjectCard from '#lib/components/ProjectCard.svelte';
	import TicketCard from '#lib/components/TicketCard.svelte';
	import TicketPanel, { STATUSES } from '#lib/components/TicketPanel.svelte';
	import { fly } from 'svelte/transition';
	import { expoOut } from 'svelte/easing';

	type Ticket = Row<'items'>;
	type Status = (typeof STATUSES)[number];
	const label = (s: Status) => ({ todo: m.status_todo, doing: m.status_doing, review: m.status_review, done: m.status_done })[s]();
	/** More than this in Doing is a hint to finish something first. */
	const WIP = 3;

	// ---- Which page: My board (dated tickets, in the planner) or the Backlog (not picked up yet) -----
	const backlog = $derived(page.url.searchParams.get('view') === 'backlog');
	let query = $state('');
	let queryInput = $state<HTMLInputElement>();
	let hover = $state<string | null>(null);

	const SORT_LABEL: Record<Sort, () => string> = {
		priority: m.board_sort_priority,
		due: m.board_sort_due,
		project: m.board_sort_project,
		difficulty: m.board_sort_difficulty,
		estimate: m.board_sort_estimate,
		added: m.board_sort_added
	};
	const sortOptions = SORTS.map((s) => ({ value: s, label: SORT_LABEL[s]() }));
	const cmp = $derived(comparator(board.sort, (id) => data.projectById.get(id)?.code ?? ''));

	// The board opens in three short tasks: its frame and column heads, then the columns worked out (every ticket
	// filtered and sorted) with the top of each, then a screenful. All of it in the page's first task was a freeze.
	let settled = $state(false);
	$effect(() => {
		const r = requestAnimationFrame(() => setTimeout(() => (settled = true)));
		return () => cancelAnimationFrame(r);
	});
	let drawn = $state(false);
	$effect(() => {
		if (!settled || drawn) return;
		const t = setTimeout(() => (drawn = true));
		return () => clearTimeout(t);
	});
	/** Subtasks live inside their parent; the board lists the parents. */
	const shown = $derived((settled ? data.tickets : []).filter((t) => !t.parent_id && filters.visible(t.project_id) && matches(t, query)));
	const planner = $derived(shown.filter((t) => !!t.due_at).sort(cmp));
	const waiting = $derived(shown.filter((t) => !t.due_at).sort(cmp));
	const cols = $derived(STATUSES.map((s) => ({ s, all: planner.filter((t) => t.status === s) })));
	/** A project that holds no other project is shown as one card holding its items. */
	const isLeaf = (id: string) => !data.parentProjects.has(id);
	/** The cards as j and k walk them. ponytail: in lanes the walk is by column, not lane by lane. */
	const walk = (ci: number) => (backlog ? waiting : (cols[ci]?.all ?? []));
	/**
	 * Every column shows the same number of cards, and more arrive as the board scrolls near its end:
	 * rendering every card at once froze a busy board.
	 */
	const FIRST = 12; // a tall screenful
	const STEP = 12;
	let more = $state<number | null>(null);
	// a new filter, sort or search starts the columns short again
	$effect(() => {
		void [query, filters.ids.join(), board.sort, backlog, board.lanes];
		more = null;
	});
	const limit = $derived(more ?? (drawn ? FIRST : 4));
	/** The cards a column shows: as many as every other column, and always as far as the selected card. */
	const cut = (groups: Group<Ticket>[]) => take(groups, limit, (t) => t.id === sel);
	const backlogCut = $derived(cut(waiting.map((item) => ({ item }))));
	// a lane per top-level project, with what is in its sub-projects too
	const roots = $derived(new Set(planner.map((t) => data.rootOf(t.project_id))));
	const lanes = $derived(
		data.projects
			.filter((c) => !c.parent_id && !c.archived && filters.visible(c.id) && roots.has(c.id))
			.map((c) => ({ c, cells: cols.map((col) => col.all.filter((t) => data.rootOf(t.project_id) === c.id)) }))
	);
	// near the end of what scrolls (the columns on a wide screen, else the page), the next cards come in;
	// each step checks again at once while the end is still in reach, so a tall screen fills itself
	let sentinel = $state<HTMLElement>();
	$effect(() => {
		void limit;
		if (!sentinel) return;
		const root = wide ? sentinel.parentElement : null;
		return nearEnd(sentinel, root, 800, () => (more = limit + STEP));
	});
	// The scrollbar's thumb is sized by what is built, so it would shrink with every batch. The room the cards still to come
	// will take is held under the columns instead, guessed from the cards already built: the thumb starts near its final size.
	// That space is what the check watches: while any of it is near the screen (a jump to the end of the bar), cards keep coming.
	let reserve = $state(0);
	// Measured when the browser has laid the cards out (a ResizeObserver runs then): reading the rects as they were built
	// forced a layout in the middle of every batch. The reserve sits below the bar, so setting it does not move what is read.
	$effect(() => {
		const [bar, n] = [sentinel, limit];
		const host = bar?.parentElement;
		const first = backlog ? host?.firstElementChild : host?.querySelector('.zone');
		if (!bar || !host || !first || board.lanes) return void (reserve = 0);
		const left = backlog ? waiting.length - n : Math.max(0, ...cols.map((c) => c.all.length - n));
		const ro = new ResizeObserver(() => {
			const built = bar.getBoundingClientRect().top - first.getBoundingClientRect().top - 8; // 8: the grid's gap
			reserve = Math.round((built / n) * left);
		});
		ro.observe(host);
		return () => ro.disconnect();
	});
	/** The cards left out below the line, everywhere on the page. */
	const hidden = $derived.by(() => {
		const over = (list: unknown[]) => Math.max(0, list.length - limit);
		if (backlog) return backlogCut.hidden;
		if (board.lanes) return lanes.reduce((n, l) => n + l.cells.reduce((k, c) => k + over(c), 0), 0);
		return cols.reduce((n, c) => n + over(c.all), 0);
	});

	// ---- Selection, the draft and the panel ----------------------------------------------------
	let sel = $state<string | null>(null);
	let draft = $state<Draft | null>(null);
	let seq = $state(0);
	let focusDue = $state(false);
	let picking = $state(false);
	const open = $derived(sel !== null || draft !== null);

	// the panel slides in from the right beside the board and rises as a modal on a narrow screen; not at all for reduced motion
	function slideIn() {
		const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const wide = matchMedia('(min-width: 1280px)').matches;
		return { x: wide ? 420 : 0, y: wide ? 0 : 16, duration: calm || board.pinned ? 0 : 280, easing: expoOut };
	}
	// a ticket deleted elsewhere (or by Delete) closes its panel
	$effect(() => {
		if (sel && !data.ticketById.has(sel)) sel = null;
	});
	$effect(() => {
		if (!open) picking = false;
	});

	/** A blank ticket: HEAD's project, and on My board a week out (a ticket needs a date to be on it). */
	function blank(status: Status = 'todo'): Draft {
		const project = ui.head.project && data.projectById.has(ui.head.project) ? ui.head.project : '';
		return { ...DEFAULT_DRAFT, after: [], project, status, due: backlog ? '' : addDays(data.today, 7) };
	}
	const select = (id: string | null, due = false) => ((sel = id), (draft = null), (focusDue = due), (picking = false));
	function startDraft(s: Status = 'todo') {
		draft = blank(s);
		sel = null;
		focusDue = false;
		picking = false;
		seq++;
	}
	// Kept open, the panel is never empty: it shows the ticket picked, or a blank new one.
	let wide = $state(false);
	$effect(() => {
		const q = matchMedia('(min-width: 1280px)');
		wide = q.matches;
		const on = () => (wide = q.matches);
		q.addEventListener('change', on);
		return () => q.removeEventListener('change', on);
	});
	const close = () => ((sel = null), (draft = board.pinned && wide ? blank() : null), (focusDue = false), (picking = false));
	$effect(() => {
		if (board.pinned && wide && sel === null && draft === null) draft = blank();
	});

	/** Change a ticket, and offer to take it back. */
	function change(id: string, patch: Record<string, unknown>) {
		const t = data.ticketById.get(id);
		if (!t) return;
		const what = 'status' in patch ? m.ticket_moved({ title: t.title, status: label(patch.status as Status) }) : t.title;
		let undo = data.changeItem(id, patch as Partial<Ticket>);
		act(what, { undo: () => undo(), redo: () => (undo = data.changeItem(id, patch as Partial<Ticket>)) });
	}

	// ---- Clicking a card: open it, fill the draft's project, or pick it for After ------------------
	const refused = $derived(sel ? data.ws.notWaitable(sel) : null);
	const canPick = (t: Ticket) => canWaitOn(t, refused);
	/** What After holds right now, for the ticket or the draft being edited. */
	const picked = $derived(sel ? data.waitsOf(sel) : (draft?.after ?? []));
	function clickCard(t: Ticket) {
		if (picking) {
			if (!canPick(t)) return;
			if (sel) (picked.includes(t.id) ? data.removeDep : data.addDep).call(data, sel, t.id);
			else if (draft) draft.after = picked.includes(t.id) ? draft.after.filter((x) => x !== t.id) : [...draft.after, t.id];
		} else if (sel === t.id) close(); // the selected ticket again: unselect it
		else select(t.id);
	}
	/** Clicking a column while a draft is open starts it there. */
	function clickColumn(e: MouseEvent, s: Status) {
		if (draft && !(e.target as Element).closest('.tk, .add, .pc')) draft.status = s;
	}
	/** Tickets outlined: what is picked while picking, else what the hovered ticket waits on. */
	const ring = $derived(new Set(picking ? picked : hover ? data.blockers(hover) : []));

	// ---- Dragging (My board: across columns sets the status) ----------------------------------------
	let drag = $state<string | null>(null);
	let over = $state<Status | null>(null);
	function drop(e: DragEvent, s: Status) {
		e.preventDefault();
		const id = drag;
		drag = over = null;
		const t = id ? data.ticketById.get(id) : undefined;
		if (!t) return;
		if (t.status !== s) change(t.id, { status: s });
		else select(t.id);
	}

	// ---- Keyboard ------------------------------------------------------------------------------
	let goUntil = 0;
	let prioUntil = 0;
	function onkeydown(e: KeyboardEvent) {
		if (escapeTip(e)) return; // Esc belongs to an open tooltip first
		if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
		const key = e.key.toLowerCase();
		const t = e.target as Element;
		// the keys inside an open menu are the menu's (arrows walk it, letters jump, Esc closes it)
		if (t.closest?.('[role="listbox"]')) return;
		if (typing(t) || t.closest?.('dialog')) {
			// Escape leaves a field and then closes the panel (the field has saved on blur)
			if (e.key === 'Escape' && t.closest?.('.panel')) (t as HTMLElement).blur();
			else if (e.key === 'Escape' && t === queryInput) {
				query = '';
				queryInput?.blur();
			}
			return;
		}
		if (keyOff(e)) return; // one-key shortcuts are off (arrows, Enter and Esc still work)
		// "G" then a letter is the app's go-to; leave the letter to it
		if (Date.now() < goUntil) return void (goUntil = 0); // that key was the app's, and ends the wait
		if (key === 'g') return void (goUntil = Date.now() + 1500);

		const wasPrio = Date.now() < prioUntil;
		prioUntil = 0;
		const cur = sel ? data.ticketById.get(sel) : undefined;
		const ci = !backlog && cur ? Math.max(0, STATUSES.indexOf(cur.status)) : 0;
		const list = walk(ci);
		const at = cur ? list.findIndex((x) => x.id === cur.id) : -1;
		const go = (c: number, i: number) => {
			const next = walk(Math.min(3, Math.max(0, c)));
			const pick = next[Math.min(next.length - 1, Math.max(0, i))];
			if (pick) select(pick.id);
		};

		if (e.key === 'Escape') return picking ? (e.preventDefault(), (picking = false)) : open ? (e.preventDefault(), close()) : undefined;
		if (e.key === 'Enter' && picking) picking = false;
		else if (key === 'c') startDraft(backlog ? 'todo' : (cur?.status ?? 'todo'));
		else if (key === '/') queryInput?.focus();
		else if (key === 'v') saveBoard({ detailed: !board.detailed });
		else if (key === 'a' && open) picking = !picking;
		else if (key === 'j' || e.key === 'ArrowDown') go(ci, cur ? at + 1 : 0);
		else if (key === 'k' || e.key === 'ArrowUp') go(ci, cur ? at - 1 : 0);
		else if (!backlog && (key === 'h' || e.key === 'ArrowLeft')) go(ci - 1, Math.max(at, 0));
		else if (!backlog && (key === 'l' || e.key === 'ArrowRight')) go(ci + 1, Math.max(at, 0));
		else if (cur && wasPrio && /^[1-4]$/.test(key)) change(cur.id, { priority: Number(key) });
		else if (cur && key === 'p') prioUntil = Date.now() + 1500;
		else if (cur && /^[1-4]$/.test(key)) change(cur.id, { status: STATUSES[Number(key) - 1] });
		else if (cur && key === 'd') select(cur.id, true);
		else if (cur && key === 'u' && !cur.due_at) select(cur.id, true);
		else return;
		e.preventDefault();
	}
</script>

<svelte:head><title>{m.nav_board()}</title></svelte:head>
<!-- capture phase: C, J, K and the rest mean something else app-wide, and the board takes them first -->
<svelte:window onkeydowncapture={onkeydown} />

<div class="app-page board" class:open class:isbacklog={backlog} style="--page-w: none">
	<header class="page-head">
		<div>
			<h1>{m.nav_board()}</h1>
			<p class="sub num" style:visibility={settled ? null : "hidden"}>{backlog ? m.board_sub_backlog({ count: waiting.length }) : m.board_sub({ count: planner.length })}</p>
		</div>
		<Tooltip text={m.board_pin()}><button class="pin" class:on={board.pinned} aria-pressed={board.pinned} aria-label={m.board_pin()} onclick={() => (saveBoard({ pinned: !board.pinned }), board.pinned || close())}><Icon name="panel-right" size={16} /></button></Tooltip>
	</header>

	<FilterChips />

	<div class="bar">
		<Tooltip text={m.board_filter()} shortcut="/"><label class="find">
			<Icon name="search" size={14} />
			<input bind:this={queryInput} bind:value={query} name="q" type="search" placeholder={m.board_filter()} aria-label={m.board_filter()} maxlength="80" />
		</label></Tooltip>
		<div class="sort">
			<Select ariaLabel={m.board_sort()} value={board.sort} options={sortOptions} onchange={(v) => saveBoard({ sort: v })} maxVisible={6} />
		</div>
		<div class="seg" role="group" aria-label={m.board_density()}>
			<Tooltip text={m.board_simple_tip()} shortcut="V"><button class:on={!board.detailed} aria-pressed={!board.detailed} onclick={() => saveBoard({ detailed: false })}>{m.board_simple()}</button></Tooltip>
			<Tooltip text={m.board_detailed_tip()} shortcut="V"><button class:on={board.detailed} aria-pressed={board.detailed} onclick={() => saveBoard({ detailed: true })}>{m.board_detailed()}</button></Tooltip>
		</div>
		{#if !backlog}
			<Tooltip text={m.board_lanes_tip()}><button class="toggle" class:on={board.lanes} aria-pressed={board.lanes} onclick={() => saveBoard({ lanes: !board.lanes })}>{m.board_lanes()}</button></Tooltip>
		{/if}
		<span class="sp"></span>
		<button class="btn btn-primary" onclick={() => startDraft()}><Icon name="plus" size={16} />{m.board_new()} <kbd>C</kbd></button>
	</div>

	{#snippet card(t: Ticket, bare = false)}
		<TicketCard
			{t}
			{bare}
			detailed={board.detailed || sel === t.id}
			sel={sel === t.id}
			dim={picking && !canPick(t)}
			ring={ring.has(t.id)}
			pickup={backlog}
			onopen={() => clickCard(t)}
			onpickup={() => select(t.id, true)}
			onhover={(on) => (hover = on ? t.id : null)}
			ondragstart={(e) => {
				drag = t.id;
				e.dataTransfer?.setData('text/plain', t.title);
				if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
			}}
			ondragend={() => (drag = over = null)}
		/>
	{/snippet}

	{#snippet showMore()}
		{#if hidden}<div class="more-bar" style:height={reserve ? reserve + 'px' : null} bind:this={sentinel} aria-hidden="true"></div>{/if}
	{/snippet}

	{#snippet zone(s: Status, list: Ticket[])}
		{@const shown = cut(groupByProject(list, isLeaf))}
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<div
			class="zone"
			class:over={over === s && !!drag}
			onclick={(e) => clickColumn(e, s)}
			ondragover={(e) => {
				if (!drag) return;
				e.preventDefault();
				over = s;
			}}
			ondragleave={(e) => !(e.currentTarget as Element).contains(e.relatedTarget as Node) && (over = null)}
			ondrop={(e) => drop(e, s)}
		>
			{#each shown.shown as g ('project' in g ? 'p:' + g.project : g.item.id)}
				{#if 'project' in g}
					<ProjectCard id={g.project}>{#each g.items as t (t.id)}{@render card(t, true)}{/each}</ProjectCard>
				{:else}{@render card(g.item)}{/if}
			{/each}
		</div>
	{/snippet}

	{#snippet head(s: Status, n: number)}
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
		<h2 onclick={(e) => clickColumn(e, s)}>
			{label(s)}
			{#if s === 'doing' && n > WIP}
				<!-- the red count is a focus stop so the keyboard reaches the tip that explains it -->
				<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
				<Tooltip text={m.board_wip({ max: WIP })}><span class="n num wip" role="img" tabindex="0" aria-label="{n}: {m.board_wip({ max: WIP })}">{n}</span></Tooltip>
			{:else}
				<span class="n num">{n}</span>
			{/if}
			<span class="sp"></span>
			<Tooltip text={m.board_new_in({ status: label(s) })}><button class="add" aria-label={m.board_new_in({ status: label(s) })} onclick={() => startDraft(s)}><Icon name="plus" size={14} /></button></Tooltip>
		</h2>
	{/snippet}

	<div class="work" class:open>
		{#if backlog}
			<section class="backlog" aria-label={m.board_backlog()}>
				{#each backlogCut.shown as g ('item' in g ? g.item.id : g.project)}{#if 'item' in g}{@render card(g.item)}{/if}{/each}
				{@render showMore()}
				{#if settled && !waiting.length}<p class="empty">{m.board_backlog_empty()}</p>{/if}
			</section>
		{:else if board.lanes}
			<div class="lanes">
				<div class="heads">
					{#each cols as col (col.s)}<div class="hd">{@render head(col.s, col.all.length)}</div>{/each}
				</div>
				{#each lanes as { c, cells } (c.id)}
					<section class="lane" aria-label={c.code}>
						<h3><ProjectTag project={c} name /></h3>
						<div class="cells">
							{#each cols as col, i (col.s)}
								<div class="cell" aria-label={`${c.code} · ${label(col.s)}`} role="group">{@render zone(col.s, cells[i])}</div>
							{/each}
						</div>
					</section>
				{/each}
				{@render showMore()}
			</div>
		{:else}
			<div class="cols">
				{#each cols as col (col.s)}
					<section class="col" aria-label={label(col.s)}>
						{@render head(col.s, col.all.length)}
						{@render zone(col.s, col.all)}
					</section>
				{/each}
				{@render showMore()}
			</div>
		{/if}

		{#if open}
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
			<div class="side" transition:fly={slideIn()} onclick={(e) => e.target === e.currentTarget && !picking && close()}>
				<TicketPanel id={sel} bind:draft {seq} {focusDue} {picking} fresh={() => blank()} onpick={(on) => (picking = on)} onclose={close} onhide={() => (saveBoard({ pinned: false }), close())} oncreated={(id) => select(id)} onchange={change} />
			</div>
		{/if}
	</div>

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
	/* keeping the panel open only means something where it sits beside the board */
	.pin {
		display: none;
		align-self: flex-start;
		place-items: center;
		width: 32px;
		height: 32px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--surface);
		color: var(--muted);
	}
	.pin:hover {
		background: var(--hover);
	}
	.pin.on {
		background: var(--raised);
		color: var(--text);
	}
	.find {
		display: flex;
		align-items: center;
		gap: 6px;
		width: 190px;
		height: 32px;
		padding: 0 10px;
		border: 1px solid var(--control-line);
		border-radius: 8px;
		background: var(--surface);
		color: var(--faint);
	}
	.find:focus-within {
		border-color: var(--accent-text);
	}
	.find input {
		flex: 1;
		min-width: 0;
		border: 0;
		outline: 0;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 13px;
	}
	.sort {
		width: 150px;
	}
	.sort :global(.sel) {
		min-height: 32px;
		height: 32px;
		padding-top: 0;
		padding-bottom: 0;
		font-size: 13px;
	}
	.seg {
		display: inline-flex;
		border: 1px solid var(--line);
		border-radius: 10px;
		padding: 3px;
		background: var(--surface);
		gap: 2px;
	}
	.seg button,
	.toggle {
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
	.toggle {
		height: 32px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--surface);
	}
	.seg button:hover,
	.toggle:hover {
		background: var(--hover);
	}
	.seg button.on,
	.toggle.on {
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
		min-height: 0;
	}
	.cols {
		display: grid;
		/* the four statuses, and a row under them for Show more */
		grid-template-columns: repeat(4, minmax(190px, 1fr));
		grid-template-rows: auto auto;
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
	h2 {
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
	.n.wip {
		color: var(--warn);
		font-weight: 600;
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
		flex: 1;
		gap: 8px;
		padding: 4px 10px 10px;
		min-height: 64px;
		border-radius: 10px;
		margin: 0 4px 4px;
	}
	/* a card with overflow: hidden may shrink to nothing in a full column: never let it */
	.zone > :global(*) {
		flex-shrink: 0;
	}
	/* under all the columns: when it comes near, more cards come in */
	.more-bar {
		grid-column: 1 / -1;
		grid-row: 2;
		height: 1px;
	}
	.backlog .more-bar {
		grid-row: auto;
	}
	.zone.over {
		outline: 1.5px dashed var(--accent-text);
		outline-offset: -2px;
		background: var(--accent-wash);
	}

	/* swimlanes: one row per project across the four statuses */
	.lanes {
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-width: 0;
		overflow-x: auto;
	}
	.heads,
	.cells {
		display: grid;
		grid-template-columns: repeat(4, minmax(190px, 1fr));
		gap: 8px;
	}
	.hd {
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 12px;
	}
	.lane {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 8px 0 4px;
	}
	.lane h3 {
		margin: 0;
		padding-left: 4px;
		font-size: 13px;
		font-weight: 600;
	}
	.cell {
		display: flex;
		flex-direction: column;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 12px;
		min-height: 90px;
	}

	/* no heading above a lane's cards, so the same room above as below */
	.cell .zone {
		padding-top: 10px;
		margin-top: 4px;
	}
	.backlog {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
		gap: 8px;
		align-items: start;
		align-content: start;
		padding: 10px;
		min-height: 420px;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 12px;
	}
	.empty {
		grid-column: 1 / -1;
		margin: 0;
		color: var(--muted);
	}

	/* the panel: a second sidebar on a wide screen, a modal on a narrow one */
	.side {
		position: fixed;
		inset: 0;
		z-index: 30;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 12px;
		background: var(--overlay);
	}
	.side :global(.panel) {
		flex: 1;
		max-width: 520px;
		max-height: 100%;
		border-radius: 14px;
	}
	/* with the sidebar in place the four columns always share the width, panel open or not: no sideways scroll
	   (a phone keeps full-width columns to swipe through) */
	@media (min-width: 900px) {
		.cols,
		.heads,
		.cells {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
		/* the columns never need a sideways scroll here, so a frame mid-slide (the panel's padding) can't flash its bar */
		.cols,
		.lanes {
			overflow-x: hidden;
		}
	}
	@media (min-width: 1280px) {
		.board:not(.isbacklog) {
			transition: padding-right 0.28s var(--ease-out-expo);
		}
		.board.open {
			padding-right: 448px;
		}
		.pin {
			display: grid;
		}
		.side {
			inset: 0 0 0 auto;
			width: 420px;
			padding: 0;
			background: none;
			align-items: stretch;
			justify-content: stretch;
		}
		.side :global(.panel) {
			max-width: none;
			border-radius: 0;
			border-width: 0 0 0 1px;
		}
		/* the page is exactly the screen and the columns fill what the heading and filters leave: only they scroll */
		.board {
			height: 100dvh;
			box-sizing: border-box;
		}
		/* (body: outranks the app layout's own main rule whichever stylesheet loads last) */
		:global(body main:has(.board)) {
			padding-bottom: 0;
		}
		.work {
			flex: 1;
			grid-template-rows: minmax(0, 1fr);
		}
		/* sized by their cards: a fixed least height capped the columns at the box and the cards ran out of them
		   (stretch still makes all four as tall as the longest, and at least the box) */
		.col {
			min-height: auto;
		}
		/* a project's header sticks just under the column names (see ProjectCard) */
		.cols {
			--stick-as: sticky;
			--stick: 47px;
		}
		.lanes {
			--stick-as: sticky;
			--stick: 48px;
		}
		/* the column names stay in view while the cards scroll under them */
		.col h2 {
			position: sticky;
			top: 0;
			z-index: 2;
			background: var(--surface);
			/* the column's own top edge and corners, laid over it: stuck, it still looks like the top of the column */
			margin: -1px -1px 0;
			border: 1px solid var(--line);
			border-bottom: 0;
			border-radius: 12px 12px 0 0;
			/* the page colour in the corners the rounding leaves, so cards scrolling under never show there */
			box-shadow: 0 -12px 0 var(--bg);
		}
		.heads {
			position: sticky;
			top: 0;
			z-index: 2;
			background: var(--bg);
		}
		.cols,
		.lanes,
		.backlog {
			min-height: 0;
			overflow-y: auto;
		}
	}
</style>
