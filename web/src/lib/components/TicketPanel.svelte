<script lang="ts" module>
	export const STATUSES = ['todo', 'doing', 'review', 'done'] as const;
	export const PRIORITIES = [1, 2, 3, 4] as const;
</script>

<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { archive } from '#lib/state/archive.js';
	import { askRemove } from '#lib/state/remove.js';
	import { board, saveBoard } from '#lib/state/board-prefs.svelte.js';
	import { canWaitOn, nextDraft, type Draft, type Lockable } from '#lib/board.js';
	import { localDate, fmtMinutes } from '#lib/date.js';
	import { projectColor } from '#lib/color.js';
	import ProjectTag from './ProjectTag.svelte';
	import Icon from './Icon.svelte';
	import Select from './Select.svelte';
	import { projectOptions } from '#lib/projects.js';
	import LabelPicker from './LabelPicker.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';

	type Status = (typeof STATUSES)[number];

	/**
	 * The ticket's side panel. With an `id` it edits that ticket, every change saved as it is made;
	 * without one it edits `draft` (owned by the board, so a click on a column or a ticket can fill it in)
	 * and is created by the button (Enter in the title, Ctrl+Enter; Ctrl+Shift+Enter starts another).
	 */
	let {
		id = null,
		draft = $bindable(null),
		seq = 0,
		focusDue = false,
		picking = false,
		fresh,
		onclose,
		onhide,
		oncreated,
		onchange,
		onpick
	}: {
		id?: string | null;
		draft?: Draft | null;
		/** Changes whenever a new draft starts, to put the cursor back in the title. */
		seq?: number;
		focusDue?: boolean;
		/** The board is waiting for clicks on tickets to add to After. */
		picking?: boolean;
		/** A blank draft with the board's defaults, for the next ticket after one is created. */
		fresh: () => Draft;
		onclose: () => void;
		/** The X: put the panel away (the board also unpins it). */
		onhide: () => void;
		oncreated: (id: string) => void;
		/** A change to an existing ticket, so the board can make it undoable. */
		onchange: (id: string, patch: Record<string, unknown>) => void;
		onpick: (on: boolean) => void;
	} = $props();

	const LEVELS = [m.item_level_light, m.item_level_easy, m.item_level_medium, m.item_level_hard, m.item_level_hardest];
	const t = $derived(id ? data.ticketById.get(id) : undefined);
	// the draft is always there when there is no id; this keeps the template free of null checks
	const d = $derived(draft as Draft);

	const toDay = (iso: string | null | undefined) => (iso ? localDate(iso) : '');
	const toIso = (day: string) => (day ? new Date(`${day}T23:59`).toISOString() : null);
	const label = (s: Status) => ({ todo: m.status_todo, doing: m.status_doing, review: m.status_review, done: m.status_done })[s]();

	// the fields that are being typed in hold their own text, and take the ticket's again when another one is picked
	let title = $state('');
	let notes = $state('');
	let est = $state(60);
	// (read through primitives, so a refresh that brings the same values back leaves what is being typed alone)
	const tTitle = $derived(t?.title ?? '');
	const tNotes = $derived(t?.notes ?? '');
	/** A ticket with sub-items: its estimate is theirs added up, kept by the database. */
	const holds = $derived(!!t && data.tickets.some((i) => i.parent_id === t.id));
	const tEst = $derived(t ? (holds ? (data.facts.items[t.id]?.est ?? t.est_minutes) : t.est_minutes) : 60);
	$effect(() => void (title = tTitle));
	$effect(() => void (notes = tNotes));
	$effect(() => void (est = tEst));

	const short = $derived(t ? data.overloadedById.get(t.id) : undefined);
	const project = $derived(data.projectById.get(t?.project_id ?? d?.project ?? ''));

	function set(patch: Record<string, unknown>) {
		if (id) onchange(id, patch);
	}

	/** What it waits on: saved for a ticket, picked so far for a draft. */
	const after = $derived(id ? data.waitsOf(id) : (d?.after ?? []));
	/** What it waits on through what it sits in (its parent, its project): shown, but changed there. */
	const inherited = $derived(id ? data.inheritedWaits(id).filter((w) => !after.includes(w.on)) : []);
	const titleOf = (tid: string) => data.nameOf(tid);
	/** The colour of a ticket's project (or of the project itself), for the edge of its chip (as on the board's cards). */
	const edge = (tid: string) => {
		const c = data.projectById.get(tid) ?? data.projectById.get(data.ticketById.get(tid)?.project_id ?? '');
		return `--c: ${c ? projectColor(c.color) : 'var(--line-strong)'}`;
	};
	function stopWaiting(tid: string) {
		if (id) void data.removeDep(id, tid);
		else d.after = d.after.filter((x) => x !== tid);
	}

	function startWaiting(tid: string) {
		if (id) void data.addDep(id, tid);
		else d.after = [...d.after, tid];
	}
	// type to find a ticket to wait on (the other way is clicking it on the board)
	let find = $state('');
	let findOpen = $state(false);
	let hi = $state(0);
	const found = $derived.by(() => {
		const q = find.trim().toLowerCase();
		const refused = id ? data.ws.notWaitable(id) : null;
		// tickets first, then projects (waiting on one waits on all its unfinished work)
		const tickets = data.live.filter((c) => !after.includes(c.id) && canWaitOn(c, refused)).map((c) => ({ id: c.id, code: data.projectById.get(c.project_id)?.code ?? '', title: c.title }));
		const projects = data.waitableProjects(id ?? null, after, id ? null : d?.project).map(({ project: p }) => ({ id: p.id, code: m.wait_kind_project(), title: data.pathOf(p.id) }));
		return [...tickets, ...projects].filter((c) => !q || `${c.code} ${c.title}`.toLowerCase().includes(q)).slice(0, 8);
	});
	function findKey(e: KeyboardEvent) {
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			findOpen = true;
			hi = (hi + (e.key === 'ArrowDown' ? 1 : -1) + Math.max(found.length, 1)) % Math.max(found.length, 1);
		} else if (e.key === 'Enter' && findOpen && found[hi]) {
			e.preventDefault();
			e.stopPropagation(); // not the panel's Enter, which creates the ticket
			pickFound(found[hi].id);
		} else if (e.key === 'Escape' && (find || findOpen)) {
			e.stopPropagation();
			find = '';
			findOpen = false;
		}
	}
	function pickFound(tid: string) {
		startWaiting(tid);
		find = '';
		hi = 0;
	}

	const NEW = '__new';
	let newCode = $state('');
	const creatingProject = $derived(!id && d.project === NEW);

	async function create(another = board.another) {
		const text = d.title.trim();
		if (!text || (creatingProject && !newCode.trim())) return;
		if (creatingProject) {
			const code = newCode.trim();
			const existing = data.projects.find((c) => c.code.toLowerCase() === code.toLowerCase());
			const cid = existing?.id ?? crypto.randomUUID();
			// the ticket references the project, so the project is saved first
			if (!existing) await data.addProjects([{ id: cid, code, name: code }]);
			if (data.error) return;
			d.project = cid;
			newCode = '';
		}
		const newId = crypto.randomUUID();
		void data.addItems([
			{ id: newId, project_id: d.project || null, title: text, due_at: toIso(d.due), est_minutes: Math.max(5, d.est || 60), difficulty: 3, notes: d.notes.trim() || null, status: d.status, priority: d.priority, labels: d.labels }
		]);
		for (const w of d.after) void data.addDep(newId, w);
		if (another) {
			draft = nextDraft(d, board.locks, fresh());
			titleInput?.focus();
		} else oncreated(newId);
	}

	function toggleLock(k: Lockable) {
		saveBoard({ locks: board.locks.includes(k) ? board.locks.filter((x) => x !== k) : [...board.locks, k] });
	}

	let dueInput = $state<HTMLInputElement>();
	let titleInput = $state<HTMLInputElement>();
	$effect(() => {
		void seq; // a new draft: the cursor goes back to the title
		if (focusDue && id) dueInput?.focus();
		else if (!id) titleInput?.focus();
	});

	const current = $derived<Status>(t?.status ?? d?.status ?? 'todo');
	const prio = $derived(t?.priority ?? d?.priority ?? 3);
	const dueDay = $derived(id ? toDay(t?.due_at) : (d?.due ?? ''));
	const locking = $derived(!id && board.another);
</script>

{#snippet lock(k: Lockable, name: string)}
	{#if locking}
		{@const on = board.locks.includes(k)}
		{@const tip = on ? m.ticket_lock_on({ field: name }) : m.ticket_lock_off({ field: name })}
		<Tooltip text={tip}><button type="button" class="lockb" class:on aria-pressed={on} aria-label={tip} onclick={() => toggleLock(k)}><Icon name="lock" size={13} /></button></Tooltip>
	{/if}
{/snippet}

{#if id ? t : d}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<aside
		class="panel"
		aria-label={id ? t?.title : m.board_new()}
		onkeydown={(e) => {
			if (!id && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
				e.preventDefault();
				create(e.shiftKey ? true : board.another);
			}
		}}
	>
		<div class="top">
			<ProjectTag {project} />
			<span class="sp"></span>
			<Tooltip text={`${m.ticket_close()} (Esc)`}><button class="btn btn-ghost icon-btn" aria-label={m.ticket_close()} onclick={onhide}><Icon name="x" size={16} /></button></Tooltip>
		</div>

		<input
			id="tp-title"
			name="title"
			class="input name"
			aria-label={m.ticket_title()}
			placeholder={m.ticket_title_ph()}
			maxlength="300"
			bind:this={titleInput}
			bind:value={() => (id ? title : d.title), (v) => (id ? (title = v) : (d.title = v))}
			onblur={() => id && title.trim() && title.trim() !== t?.title && set({ title: title.trim() })}
			onkeydown={(e) => {
				if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
					e.preventDefault();
					if (id) (e.currentTarget as HTMLInputElement).blur();
					else create();
				}
			}}
		/>

		{#if short}
			<div class="warn" role="status"><i></i><span>{m.alert_short_by({ time: fmtMinutes(short.minutes) })}</span></div>
		{/if}

		<div class="fields" class:locks={locking}>
			{#if id && t}
				<span class="l">{m.ticket_project()}</span>
				<Select ariaLabel={m.ticket_project()} disabled={!!t.parent_id} value={t.project_id ?? ''} options={[{ value: '', label: m.project_none() }, ...projectOptions(data.projects, t.project_id)]} onchange={(v) => v !== (t.project_id ?? '') && set({ project_id: v || null })} />
			{:else}
				<span class="l">{m.ticket_project()}</span>
				<Select ariaLabel={m.ticket_project()} bind:value={d.project} options={[{ value: '', label: m.project_none() }, ...projectOptions(data.projects), { value: NEW, label: m.item_new_project() }]} />
				{@render lock('project', m.ticket_project())}
				{#if creatingProject}
					<label class="l" for="tp-newcode">{m.item_project_code()}</label>
					<input id="tp-newcode" class="input" bind:value={newCode} maxlength="24" placeholder="MATH 221" autocomplete="off" />
					{#if locking}<span></span>{/if}
				{/if}
			{/if}

			<span class="l" id="tp-status">{m.ticket_status()}</span>
			<div class="seg" role="group" aria-labelledby="tp-status">
				{#each STATUSES as s (s)}
					<button type="button" class:on={current === s} aria-pressed={current === s} onclick={() => (id ? set({ status: s }) : (d.status = s))}>{label(s)}</button>
				{/each}
			</div>
			{@render lock('status', m.ticket_status())}

			<span class="l" id="tp-prio">{m.ticket_priority()}</span>
			<div class="seg" role="group" aria-labelledby="tp-prio">
				{#each PRIORITIES as p (p)}
					<button type="button" class:on={prio === p} class:p1={p === 1 && prio === 1} aria-pressed={prio === p} onclick={() => (id ? set({ priority: p }) : (d.priority = p))}>P{p}</button>
				{/each}
			</div>
			{@render lock('priority', m.ticket_priority())}

			<label for="tp-due">{m.ticket_due()}</label>
			<div class="due">
				<input
					id="tp-due"
					class="input"
					type="date"
					bind:this={dueInput}
					value={dueDay}
					onchange={(e) => (id ? set({ due_at: toIso(e.currentTarget.value) }) : (d.due = e.currentTarget.value))}
				/>
				{#if dueDay}<button type="button" class="btn btn-ghost" onclick={() => (id ? set({ due_at: null }) : (d.due = ''))}>{m.ticket_clear_due()}</button>{/if}
			</div>
			{@render lock('due', m.ticket_due())}
			<p class="hint">{dueDay ? m.ticket_due_in() : m.ticket_due_out()}</p>

			<span class="l" id="tp-after">{m.ticket_after()}</span>
			<div class="afters" role="group" aria-labelledby="tp-after">
				<div class="afind">
					<input
						class="input"
						name="after-search"
						type="search"
						role="combobox"
						aria-expanded={findOpen}
						aria-controls="tp-found"
						aria-label={m.ticket_after_search()}
						placeholder={m.ticket_after_search()}
						autocomplete="off"
						bind:value={find}
						oninput={() => ((findOpen = true), (hi = 0))}
						onfocus={() => (findOpen = true)}
						onblur={() => (findOpen = false)}
						onkeydown={findKey}
					/>
					{#if findOpen}
						<ul id="tp-found" class="found" role="listbox" aria-label={m.ticket_after_search()}>
							{#each found as c, i (c.id)}
								<li role="option" aria-selected={i === hi} class:on={i === hi} style={edge(c.id)} onpointerdown={(e) => (e.preventDefault(), pickFound(c.id))} onpointermove={() => (hi = i)}>
									<span class="fc">{c.code}</span>{c.title}
								</li>
							{:else}
								<li class="none" role="presentation">{m.ticket_after_none()}</li>
							{/each}
						</ul>
					{/if}
				</div>
				{#if after.length || inherited.length}<div class="tags">
				{#each after as a (a)}
					<span class="chip tag" style={edge(a)}>{titleOf(a)}<Tooltip text={m.ticket_after_remove({ title: titleOf(a) })}><button type="button" aria-label={m.ticket_after_remove({ title: titleOf(a) })} onclick={() => stopWaiting(a)}><Icon name="x" size={11} /></button></Tooltip></span>
				{/each}
				{#each inherited as w (w.from + w.on)}
					<Tooltip text={m.ticket_after_inherited({ name: titleOf(w.from) })}><span class="chip tag via" style={edge(w.on)}>{titleOf(w.on)}<span class="from">{m.ticket_after_via({ name: titleOf(w.from) })}</span></span></Tooltip>
				{/each}
				</div>{/if}
				<Tooltip text={picking ? m.ticket_after_done() : m.ticket_after_add_tip()}><button type="button" class="chip add" class:on={picking} aria-pressed={picking} onclick={() => onpick(!picking)}>
					{picking ? m.ticket_after_done() : `+ ${m.ticket_after_add()}`}
				</button></Tooltip>
			</div>
			{@render lock('after', m.ticket_after())}
			{#if picking}<p class="hint pick" role="status">{m.ticket_after_hint()}</p>{/if}

			<label for="tp-est">{m.ticket_estimate()}</label>
			<div class="due">
				<Tooltip text={holds ? m.item_hours_sum() : undefined}>
				<input
					id="tp-est"
					class="input num"
					type="number"
					min="5"
					step="5"
					readonly={holds}
					bind:value={() => (id ? est : d.est), (v) => (id ? (est = v) : (d.est = v))}
					onchange={() => id && !holds && est >= 5 && est !== t?.est_minutes && set({ est_minutes: Math.round(est) })}
				/>
				</Tooltip>
				<span class="unit">min</span>
			</div>
			{@render lock('est', m.ticket_estimate())}

			{#if t}
				<!-- shown as on the card, where its dots carry a tooltip: this is the copy anyone can always reach -->
				<span class="l">{m.board_sort_difficulty()}</span>
				<span class="diff"><span class="dots" aria-hidden="true">{#each [1, 2, 3, 4, 5] as i (i)}<i class:on={i <= t.difficulty}></i>{/each}</span>{LEVELS[t.difficulty - 1]?.() ?? t.difficulty}</span>
			{/if}

			<span class="l">{m.ticket_labels()}</span>
			{#if id}
				<LabelPicker value={data.ownLabels(id)} onchange={(v) => data.setLabels({ item: id }, v)} />
			{:else}
				<LabelPicker bind:value={d.labels} />
			{/if}
			{@render lock('labels', m.ticket_labels())}
		</div>

		<div class="notes-row">
			<label class="l" for="tp-notes">{m.ticket_notes()}</label>
			{@render lock('notes', m.ticket_notes())}
		</div>
		<textarea
			id="tp-notes"
			class="input notes"
			rows="4"
			maxlength="10000"
			bind:value={() => (id ? notes : d.notes), (v) => (id ? (notes = v) : (d.notes = v))}
			onblur={() => id && notes !== (t?.notes ?? '') && set({ notes: notes.trim() || null })}
		></textarea>

		{#if !id}
			<div class="create">
				<Tooltip text={m.ticket_another_tip()}><label class="another">
					<input type="checkbox" name="another" checked={board.another} onchange={(e) => saveBoard({ another: e.currentTarget.checked })} />
					{m.ticket_another()}
				</label></Tooltip>
				<span class="sp"></span>
				<button class="btn btn-primary" disabled={!d.title.trim() || (creatingProject && !newCode.trim())} onclick={() => create()}>{m.ticket_create()}</button>
			</div>
			{#if !data.projects.length}<p class="hint wide">{m.board_no_project()}</p>{/if}
		{:else}
			<div class="acts">
				<button class="btn btn-ghost del" onclick={() => (archive(id), onclose())}><Icon name="archive" size={14} />{m.archive_action()}</button>
				<button class="btn btn-ghost del" onclick={() => askRemove({ items: [id] })}><Icon name="trash" size={14} />{m.ticket_delete()}</button>
			</div>
		{/if}

		<dl class="keys">
			<div><dt><kbd>J</kbd><kbd>K</kbd></dt><dd>{m.ticket_keys_move()}</dd></div>
			<div><dt><kbd>H</kbd><kbd>L</kbd></dt><dd>{m.ticket_keys_col()}</dd></div>
			<div><dt><kbd>1</kbd>–<kbd>4</kbd></dt><dd>{m.ticket_keys_status()}</dd></div>
			<div><dt><kbd>P</kbd> <kbd>1</kbd>–<kbd>4</kbd></dt><dd>{m.ticket_keys_priority()}</dd></div>
			<div><dt><kbd>D</kbd></dt><dd>{m.ticket_keys_due()}</dd></div>
			<div><dt><kbd>A</kbd></dt><dd>{m.ticket_keys_after()}</dd></div>
			<div><dt><kbd>C</kbd></dt><dd>{m.ticket_keys_new()}</dd></div>
			<div><dt><kbd>V</kbd></dt><dd>{m.ticket_keys_view()}</dd></div>
		</dl>
	</aside>
{/if}

<style>
	.panel {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 16px 18px 18px;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 12px;
		min-height: 0;
		overflow-y: auto;
	}
	.top {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.sp {
		flex: 1;
	}
	.name {
		font-size: 17px;
		font-weight: 600;
		letter-spacing: -0.015em;
		height: 40px;
	}
	.fields {
		display: grid;
		grid-template-columns: 84px minmax(0, 1fr);
		align-items: center;
		gap: 10px 12px;
	}
	.fields.locks {
		grid-template-columns: 84px minmax(0, 1fr) 26px;
	}
	.fields > label,
	.l {
		color: var(--muted);
		font-size: 13px;
	}
	.hint {
		grid-column: 2 / -1;
		margin: -4px 0 0;
		color: var(--faint);
		font-size: 12px;
	}
	.hint.pick {
		color: var(--accent-text);
		margin-top: -2px;
	}
	.hint.wide {
		margin: 0;
	}
	.diff {
		grid-column: 2 / -1;
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 13px;
	}
	.diff .dots {
		display: inline-flex;
		gap: 3px;
	}
	.diff .dots i {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--line-strong);
	}
	.diff .dots i.on {
		background: var(--text);
	}
	.due {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.due .input {
		flex: 1;
		min-width: 0;
	}
	.unit {
		color: var(--muted);
		font-size: 13px;
	}
	.seg {
		display: flex;
		border: 1px solid var(--control-line);
		border-radius: 8px;
		padding: 2px;
		gap: 2px;
	}
	.seg button {
		flex: 1;
		height: 28px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 12.5px;
		font-weight: 600;
		transition: background-color 0.15s ease-out;
	}
	.seg button:hover {
		background: var(--hover);
	}
	.seg button.on {
		background: var(--raised);
		color: var(--text);
	}
	.seg button.p1 {
		color: var(--danger);
	}
	.afters {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.tags {
		display: flex;
		flex: 1 1 100%;
		flex-wrap: wrap;
		gap: 6px;
	}
	.afind {
		flex: 1 1 100%;
		position: relative;
	}
	.afind .input {
		min-height: 32px;
		height: 32px;
		padding-top: 0;
		padding-bottom: 0;
		font-size: 13px;
	}
	.found {
		position: absolute;
		z-index: 10;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		margin: 0;
		padding: 4px;
		list-style: none;
		background: var(--raised);
		border: 1px solid var(--line-strong);
		border-radius: 10px;
		box-shadow: 0 12px 28px -8px rgb(0 0 0 / 0.45);
	}
	.found li {
		padding: 6px 8px;
		border-radius: 6px;
		font-size: 13px;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.found li.on {
		background: var(--hover);
	}
	.found .none {
		color: var(--muted);
	}
	.fc {
		margin-right: 8px;
		color: var(--muted);
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		max-width: 100%;
		height: 26px;
		padding: 0 8px;
		border: 1px solid var(--control-line);
		border-radius: 7px;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 12.5px;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.chip.tag,
	.found li[role='option'] {
		border-left: 3px solid var(--c);
	}
	/* taken on from its parent or project: no remove, it is changed there */
	.chip.via {
		border-style: dashed;
		border-left-style: solid;
	}
	.chip.via .from {
		color: var(--faint);
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.chip button {
		display: grid;
		place-items: center;
		width: 16px;
		height: 16px;
		padding: 0;
		border: 0;
		border-radius: 4px;
		background: transparent;
		color: var(--faint);
	}
	.chip button:hover {
		background: var(--hover);
		color: var(--text);
	}
	.chip.add {
		border-style: dashed;
		color: var(--muted);
	}
	.chip.add:hover {
		background: var(--hover);
	}
	.chip.add.on {
		border-style: solid;
		border-color: var(--accent-text);
		color: var(--accent-text);
		background: var(--accent-wash);
	}
	.lockb {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: var(--faint);
	}
	.lockb:hover {
		background: var(--hover);
		color: var(--text);
	}
	.lockb.on {
		background: var(--accent-wash);
		color: var(--accent-text);
	}
	.notes-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: -8px;
	}
	.notes {
		resize: vertical;
		min-height: 80px;
		line-height: 1.5;
		height: auto;
		padding-top: 8px;
	}
	.create {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.another {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		color: var(--text);
		font-size: 13px;
	}
	.warn {
		display: flex;
		gap: 10px;
		padding: 9px 12px;
		border-radius: 10px;
		border: 1px solid color-mix(in srgb, var(--danger) 40%, transparent);
		background: var(--danger-wash);
		font-size: 13px;
	}
	.warn i {
		flex: none;
		width: 4px;
		border-radius: 2px;
		background: var(--hatch-danger);
	}
	.acts {
		display: flex;
		gap: 4px;
		align-self: flex-start;
	}
	.del {
		color: var(--muted);
	}
	.keys {
		margin: auto 0 0;
		padding-top: 12px;
		border-top: 1px solid var(--line);
		display: grid;
		/* key, label, key, label: the keys of a column share a width, so the labels line up */
		grid-template-columns: auto 1fr auto 1fr;
		align-items: center;
		gap: 6px 10px;
		color: var(--faint);
		font-size: 12px;
	}
	.keys div {
		display: contents;
	}
	.keys dt {
		display: flex;
		gap: 3px;
		align-items: center;
	}
	.keys dd {
		margin: 0 8px 0 0;
	}
	kbd {
		font: 500 11px var(--font-sans);
		color: var(--muted);
		border: 1px solid var(--control-line);
		border-radius: 4px;
		padding: 0 5px;
		line-height: 16px;
	}
</style>
