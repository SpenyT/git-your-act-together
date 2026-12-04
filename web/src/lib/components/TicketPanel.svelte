<script lang="ts" module>
	export const STATUSES = ['todo', 'doing', 'review', 'done'] as const;
	export const PRIORITIES = [1, 2, 3, 4] as const;
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { localDate } from '#lib/date.js';
	import { fmtMinutes } from '#lib/date.js';
	import CourseTag from './CourseTag.svelte';
	import Icon from './Icon.svelte';
	import Select from './Select.svelte';

	type Status = (typeof STATUSES)[number];

	/**
	 * The ticket's side panel. With an `id` it edits that ticket, every change saved as it is made;
	 * without one it is a blank ticket that is created by the button (or Ctrl+Enter).
	 */
	let {
		id = null,
		status = 'todo',
		focusDue = false,
		onclose,
		oncreated,
		onchange
	}: {
		id?: string | null;
		status?: Status;
		focusDue?: boolean;
		onclose: () => void;
		oncreated: (id: string) => void;
		/** A change to an existing ticket, so the board can make it undoable. */
		onchange: (id: string, patch: Record<string, unknown>) => void;
	} = $props();

	const t = $derived(id ? data.ticketById.get(id) : undefined);

	// A blank ticket's fields. They start from HEAD's course, like the commit bar.
	let d = $state({ title: '', course: '', status: 'todo' as Status, priority: 3, due: '', est: 60, labels: '', notes: '' });
	// only a new ticket (or another column's +) starts it afresh: a live refresh of the data must not wipe what is being typed
	$effect(() => {
		if (id) return;
		const s = status;
		untrack(() => (d = { title: '', course: ui.head.course && data.courseById.has(ui.head.course) ? ui.head.course : (data.courses[0]?.id ?? ''), status: s, priority: 3, due: '', est: 60, labels: '', notes: '' }));
	});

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
	const course = $derived(data.courseById.get(t?.course_id ?? d.course));

	function set(patch: Record<string, unknown>) {
		if (id) onchange(id, patch);
	}

	function create() {
		const text = d.title.trim();
		if (!text || !d.course) return;
		const newId = crypto.randomUUID();
		void data.addItems([
			{ id: newId, course_id: d.course, kind: 'other', title: text, due_at: toIso(d.due), est_minutes: Math.max(5, d.est || 60), difficulty: 3, notes: d.notes.trim() || null, status: d.status, priority: d.priority, labels: parseLabels(d.labels) }
		]);
		oncreated(newId);
	}

	let dueInput = $state<HTMLInputElement>();
	let titleInput = $state<HTMLInputElement>();
	$effect(() => {
		if (focusDue && id) dueInput?.focus();
		else if (!id) titleInput?.focus();
	});

	const current = $derived<Status>(t?.status ?? d.status);
	const prio = $derived(t?.priority ?? d.priority);
	const dueDay = $derived(id ? toDay(t?.due_at) : d.due);
</script>

{#if id ? t : true}
	<aside class="panel" aria-label={id ? t?.title : m.board_new()}>
		<div class="top">
			<CourseTag {course} />
			<span class="sp"></span>
			<button class="btn btn-ghost icon-btn" aria-label={m.ticket_close()} onclick={onclose}><Icon name="x" size={16} /></button>
		</div>

		<input
			class="input name"
			aria-label={m.ticket_title()}
			placeholder={m.ticket_title_ph()}
			maxlength="300"
			bind:this={titleInput}
			bind:value={() => (id ? title : d.title), (v) => (id ? (title = v) : (d.title = v))}
			onblur={() => id && title.trim() && title.trim() !== t?.title && set({ title: title.trim() })}
			onkeydown={(e) => {
				if (e.key === 'Enter') {
					e.preventDefault();
					if (id) (e.currentTarget as HTMLInputElement).blur();
					else create();
				}
			}}
		/>

		{#if short}
			<div class="warn" role="status"><i></i><span>{m.alert_short_by({ time: fmtMinutes(short.minutes) })}</span></div>
		{/if}

		<div class="fields">
			{#if !id}
				<span class="l">{m.ticket_course()}</span>
				<Select ariaLabel={m.ticket_course()} bind:value={d.course} options={data.courses.filter((c) => !c.archived).map((c) => ({ value: c.id, label: c.name, course: c }))} />
			{/if}

			<span class="l" id="tp-status">{m.ticket_status()}</span>
			<div class="seg" role="group" aria-labelledby="tp-status">
				{#each STATUSES as s (s)}
					<button type="button" class:on={current === s} aria-pressed={current === s} onclick={() => (id ? set({ status: s }) : (d.status = s))}>{label(s)}</button>
				{/each}
			</div>

			<span class="l" id="tp-prio">{m.ticket_priority()}</span>
			<div class="seg" role="group" aria-labelledby="tp-prio">
				{#each PRIORITIES as p (p)}
					<button type="button" class:on={prio === p} class:p1={p === 1 && prio === 1} aria-pressed={prio === p} onclick={() => (id ? set({ priority: p }) : (d.priority = p))}>P{p}</button>
				{/each}
			</div>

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
			<p class="hint">{dueDay ? m.ticket_due_in() : m.ticket_due_out()}</p>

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

			<label for="tp-labels">{m.ticket_labels()}</label>
			<input
				id="tp-labels"
				class="input"
				placeholder={m.ticket_labels_ph()}
				bind:value={() => (id ? labels : d.labels), (v) => (id ? (labels = v) : (d.labels = v))}
				onblur={() => id && set({ labels: parseLabels(labels) })}
			/>
		</div>

		<label class="l" for="tp-notes">{m.ticket_notes()}</label>
		<textarea
			id="tp-notes"
			class="input notes"
			rows="5"
			maxlength="10000"
			bind:value={() => (id ? notes : d.notes), (v) => (id ? (notes = v) : (d.notes = v))}
			onblur={() => id && notes !== (t?.notes ?? '') && set({ notes: notes.trim() || null })}
		></textarea>

		{#if !id}
			<button class="btn btn-primary" disabled={!d.title.trim() || !d.course} onclick={create}>{m.ticket_create()}</button>
			{#if !data.courses.length}<p class="hint">{m.board_no_course()}</p>{/if}
		{:else}
			<button class="btn btn-ghost del" onclick={() => (data.deleteItem(id), onclose())}><Icon name="trash" size={14} />{m.ticket_delete()}</button>
		{/if}

		<dl class="keys">
			<div><dt><kbd>J</kbd><kbd>K</kbd></dt><dd>{m.ticket_keys_move()}</dd></div>
			<div><dt><kbd>H</kbd><kbd>L</kbd></dt><dd>{m.ticket_keys_col()}</dd></div>
			<div><dt><kbd>1</kbd>–<kbd>4</kbd></dt><dd>{m.ticket_keys_status()}</dd></div>
			<div><dt><kbd>P</kbd> <kbd>1</kbd>–<kbd>4</kbd></dt><dd>{m.ticket_keys_priority()}</dd></div>
			<div><dt><kbd>D</kbd></dt><dd>{m.ticket_keys_due()}</dd></div>
			<div><dt><kbd>C</kbd></dt><dd>{m.ticket_keys_new()}</dd></div>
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
	.fields > label,
	.l {
		color: var(--muted);
		font-size: 13px;
	}
	.hint {
		grid-column: 2;
		margin: -4px 0 0;
		color: var(--faint);
		font-size: 12px;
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
	.notes {
		resize: vertical;
		min-height: 96px;
		line-height: 1.5;
		height: auto;
		padding-top: 8px;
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
		grid-template-columns: 1fr 1fr;
		gap: 6px 14px;
		color: var(--faint);
		font-size: 12px;
	}
	.keys div {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.keys dt {
		display: flex;
		gap: 3px;
		align-items: center;
	}
	.keys dd {
		margin: 0;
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
