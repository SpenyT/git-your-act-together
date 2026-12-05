<script lang="ts" module>
	export const STATUSES = ['todo', 'doing', 'review', 'done'] as const;
	export const PRIORITIES = [1, 2, 3, 4] as const;
</script>

<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { board, saveBoard } from '#lib/state/board-prefs.svelte.js';
	import { nextDraft, type Draft, type Lockable } from '#lib/board.js';
	import { localDate, fmtMinutes } from '#lib/date.js';
	import CourseTag from './CourseTag.svelte';
	import Icon from './Icon.svelte';
	import Select from './Select.svelte';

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
		oncreated: (id: string) => void;
		/** A change to an existing ticket, so the board can make it undoable. */
		onchange: (id: string, patch: Record<string, unknown>) => void;
		onpick: (on: boolean) => void;
	} = $props();

	const t = $derived(id ? data.ticketById.get(id) : undefined);
	// the draft is always there when there is no id; this keeps the template free of null checks
	const d = $derived(draft as Draft);

	const toDay = (iso: string | null | undefined) => (iso ? localDate(iso) : '');
	const toIso = (day: string) => (day ? new Date(`${day}T23:59`).toISOString() : null);
	const parseLabels = (s: string) => [...new Set(s.split(',').map((x) => x.trim().slice(0, 30)).filter(Boolean))].slice(0, 20);
	const label = (s: Status) => ({ todo: m.status_todo, doing: m.status_doing, review: m.status_review, done: m.status_done })[s]();

	// the fields that are being typed in hold their own text, and take the ticket's again when another one is picked
	let title = $state('');
	let notes = $state('');
	let labels = $state('');
	let est = $state(60);
	// (read through primitives, so a refresh that brings the same values back leaves what is being typed alone)
	const tTitle = $derived(t?.title ?? '');
	const tNotes = $derived(t?.notes ?? '');
	const tLabels = $derived(t?.labels.join(', ') ?? '');
	const tEst = $derived(t?.est_minutes ?? 60);
	$effect(() => void (title = tTitle));
	$effect(() => void (notes = tNotes));
	$effect(() => void (labels = tLabels));
	$effect(() => void (est = tEst));

	const short = $derived(t ? data.plan.overloaded.find((o) => o.item_id === t.id) : undefined);
	const course = $derived(data.courseById.get(t?.course_id ?? d?.course ?? ''));

	function set(patch: Record<string, unknown>) {
		if (id) onchange(id, patch);
	}

	/** What it waits on: saved for a ticket, picked so far for a draft. */
	const after = $derived(id ? data.deps.filter((x) => x.item_id === id).map((x) => x.depends_on) : (d?.after ?? []));
	const titleOf = (tid: string) => data.ticketById.get(tid)?.title ?? '';
	function stopWaiting(tid: string) {
		if (id) void data.removeDep(id, tid);
		else d.after = d.after.filter((x) => x !== tid);
	}

	const NEW = '__new';
	let newCode = $state('');
	const creatingCourse = $derived(!id && d.course === NEW);

	async function create(another = board.another) {
		const text = d.title.trim();
		if (!text || !d.course || (creatingCourse && !newCode.trim())) return;
		if (creatingCourse) {
			const code = newCode.trim();
			const existing = data.courses.find((c) => c.code.toLowerCase() === code.toLowerCase());
			const cid = existing?.id ?? crypto.randomUUID();
			// the ticket references the course, so the course is saved first
			if (!existing) await data.addCourses([{ id: cid, code, name: code }]);
			if (data.error) return;
			d.course = cid;
			newCode = '';
		}
		const newId = crypto.randomUUID();
		void data.addItems([
			{ id: newId, course_id: d.course, kind: 'other', title: text, due_at: toIso(d.due), est_minutes: Math.max(5, d.est || 60), difficulty: 3, notes: d.notes.trim() || null, status: d.status, priority: d.priority, labels: parseLabels(d.labels) }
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
		<button type="button" class="lockb" class:on aria-pressed={on} aria-label={tip} title={tip} onclick={() => toggleLock(k)}><Icon name="lock" size={13} /></button>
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
			<CourseTag {course} />
			<span class="sp"></span>
			<button class="btn btn-ghost icon-btn" aria-label={m.ticket_close()} title={`${m.ticket_close()} (Esc)`} onclick={onclose}><Icon name="x" size={16} /></button>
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
			{#if !id}
				<span class="l">{m.ticket_course()}</span>
				<Select ariaLabel={m.ticket_course()} bind:value={d.course} options={[...data.courses.filter((c) => !c.archived).map((c) => ({ value: c.id, label: c.name, course: c })), { value: NEW, label: m.item_new_course() }]} />
				{@render lock('course', m.ticket_course())}
				{#if creatingCourse}
					<label class="l" for="tp-newcode">{m.item_course_code()}</label>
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
					<button type="button" class:on={prio === p} class:p1={p === 1 && prio === 1} aria-pressed={prio === p} title={m.card_priority({ p })} onclick={() => (id ? set({ priority: p }) : (d.priority = p))}>P{p}</button>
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
				{#each after as a (a)}
					<span class="chip">{titleOf(a)}<button type="button" aria-label={m.ticket_after_remove({ title: titleOf(a) })} title={m.ticket_after_remove({ title: titleOf(a) })} onclick={() => stopWaiting(a)}><Icon name="x" size={11} /></button></span>
				{/each}
				<button type="button" class="chip add" class:on={picking} aria-pressed={picking} title={picking ? m.ticket_after_done() : m.ticket_after_add_tip()} onclick={() => onpick(!picking)}>
					{picking ? m.ticket_after_done() : `+ ${m.ticket_after_add()}`}
				</button>
			</div>
			{@render lock('after', m.ticket_after())}
			{#if picking}<p class="hint pick" role="status">{m.ticket_after_hint()}</p>{/if}

			<label for="tp-est">{m.ticket_estimate()}</label>
			<div class="due">
				<input
					id="tp-est"
					class="input num"
					type="number"
					min="5"
					step="5"
					bind:value={() => (id ? est : d.est), (v) => (id ? (est = v) : (d.est = v))}
					onchange={() => id && est >= 5 && est !== t?.est_minutes && set({ est_minutes: Math.round(est) })}
				/>
				<span class="unit">min</span>
			</div>
			{@render lock('est', m.ticket_estimate())}

			<label for="tp-labels">{m.ticket_labels()}</label>
			<input
				id="tp-labels"
				class="input"
				placeholder={m.ticket_labels_ph()}
				bind:value={() => (id ? labels : d.labels), (v) => (id ? (labels = v) : (d.labels = v))}
				onblur={() => id && set({ labels: parseLabels(labels) })}
			/>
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
				<label class="another" title={m.ticket_another_tip()}>
					<input type="checkbox" name="another" checked={board.another} onchange={(e) => saveBoard({ another: e.currentTarget.checked })} />
					{m.ticket_another()}
				</label>
				<span class="sp"></span>
				<button class="btn btn-primary" disabled={!d.title.trim() || !d.course} onclick={() => create()}>{m.ticket_create()}</button>
			</div>
			{#if !data.courses.length}<p class="hint wide">{m.board_no_course()}</p>{/if}
		{:else}
			<button class="btn btn-ghost del" title={m.ticket_delete()} onclick={() => (data.deleteItem(id), onclose())}><Icon name="trash" size={14} />{m.ticket_delete()}</button>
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
	.del {
		align-self: flex-start;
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
