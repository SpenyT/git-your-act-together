<script lang="ts">
	import { untrack } from 'svelte';
	import { data } from '#lib/state/data.svelte.js';
	import { notify, ui } from '#lib/state/ui.svelte.js';
	import { addDays, fmtMinutes, localDate } from '#lib/date.js';
	import type { Kind } from '#lib/engine/index.js';
	import Icon from './Icon.svelte';

	const KINDS: Kind[] = ['exam', 'assignment', 'reading', 'project', 'other'];
	const LEVELS = ['Light', 'Easy', 'Medium', 'Hard', 'Hardest'];
	const NEW = '__new';

	let dialog: HTMLDialogElement;
	let title = $state('');
	let courseId = $state('');
	let code = $state('');
	let name = $state('');
	let kind = $state<Kind>('assignment');
	let due = $state('');
	let time = $state('23:59');
	let hours = $state(2);
	let difficulty = $state(3);
	let notes = $state('');
	let saving = $state(false);

	const creating = $derived(courseId === NEW);
	// One sheet for both: empty to add, filled in to edit an existing item.
	const item = $derived(ui.editing ? data.itemById.get(ui.editing) : undefined);
	const open = $derived(ui.adding || !!item);
	const logged = $derived(item ? (data.loggedByItem.get(item.id) ?? 0) : 0);

	function close() {
		ui.adding = false;
		ui.editing = null;
	}

	function reset() {
		code = name = '';
		if (item) {
			const at = new Date(item.due_at);
			title = item.title;
			courseId = item.course_id;
			notes = item.notes ?? '';
			kind = item.kind;
			due = localDate(at);
			time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
			hours = Math.round((item.est_minutes / 60) * 2) / 2 || 0.5;
			difficulty = item.difficulty;
			return;
		}
		title = notes = '';
		courseId = data.courses[0]?.id ?? NEW;
		kind = 'assignment';
		due = addDays(data.today, 7);
		time = '23:59';
		hours = 2;
		difficulty = 3;
	}

	$effect(() => {
		if (open && !dialog.open) {
			untrack(reset);
			dialog.showModal();
		} else if (!open && dialog.open) dialog.close();
	});

	function markDone() {
		if (!item) return;
		const { id, title: t } = item;
		void data.updateItem(id, { done_at: new Date().toISOString() });
		close();
		notify(`Marked “${t}” done`, () => data.updateItem(id, { done_at: null }));
	}
	function reopen() {
		if (!item) return;
		void data.updateItem(item.id, { done_at: null });
		close();
	}
	function remove() {
		if (!item) return;
		const n = logged ? ` and the ${fmtMinutes(logged)} logged on it` : '';
		if (!confirm(`Delete “${item.title}”${n}? This can't be undone.`)) return;
		const t = item.title;
		void data.deleteItem(item.id);
		close();
		notify(`Deleted “${t}”`);
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		saving = true;
		try {
			let cid = courseId;
			if (creating) {
				const existing = data.courses.find((c) => c.code.toLowerCase() === code.trim().toLowerCase());
				cid = existing?.id ?? crypto.randomUUID();
				// The item references the course, so the course must be saved first.
				if (!existing) await data.addCourses([{ id: cid, code: code.trim(), name: name.trim() || code.trim() }]);
				if (data.error) return;
			}
			const fields = {
				course_id: cid,
				kind,
				title: title.trim(),
				due_at: new Date(`${due}T${time || '23:59'}`).toISOString(),
				est_minutes: Math.round(hours * 60),
				difficulty,
				notes: notes.trim() || null
			};
			if (item) void data.updateItem(item.id, fields);
			else void data.addItems([fields]);
			close();
		} finally {
			saving = false;
		}
	}
</script>

<dialog
	bind:this={dialog}
	class="sheet"
	aria-labelledby="add-h"
	onclose={close}
	onclick={(e) => e.target === dialog && close()}
>
	<form onsubmit={submit}>
		<header>
			<h2 id="add-h">{item ? 'Edit item' : 'New item'}</h2>
			<button type="button" class="btn btn-ghost icon-btn" aria-label="Close" onclick={close}><Icon name="x" size={16} /></button>
		</header>
		{#if item}
			<p class="progress num">
				{#if item.done_at}Marked done.{:else}{fmtMinutes(logged)} of {fmtMinutes(item.est_minutes)} logged{/if}
			</p>
		{/if}

		<input class="title" bind:value={title} required maxlength="120" placeholder="What is it? Midterm 2, Lab 6, Chapter 9…" autocomplete="off" aria-label="Title" />

		<div class="two">
			<label class="field" class:wide={!creating}>
				<span class="label">Course</span>
				<select class="input" bind:value={courseId}>
					{#each data.courses as c (c.id)}<option value={c.id}>{c.code} · {c.name}</option>{/each}
					<option value={NEW}>+ New course</option>
				</select>
			</label>
			{#if creating}
				<label class="field">
					<span class="label">Course code</span>
					<input class="input" bind:value={code} required maxlength="24" placeholder="MATH 221" autocomplete="off" />
				</label>
				<label class="field wide">
					<span class="label">Course name <em>(optional)</em></span>
					<input class="input" bind:value={name} maxlength="80" placeholder="Linear Algebra" autocomplete="off" />
				</label>
			{/if}
		</div>

		<fieldset class="field">
			<legend class="label">Kind</legend>
			<div class="seg">
				{#each KINDS as k (k)}
					<label><input type="radio" name="kind" value={k} bind:group={kind} /><span>{k}</span></label>
				{/each}
			</div>
		</fieldset>

		<div class="two">
			<label class="field">
				<span class="label">{kind === 'exam' ? 'Exam date' : 'Due date'}</span>
				<input class="input" type="date" bind:value={due} required min={item ? undefined : data.today} />
			</label>
			<label class="field">
				<span class="label">Time</span>
				<input class="input" type="time" bind:value={time} />
			</label>
		</div>

		<div class="two">
			<label class="field">
				<span class="label">Time needed (hours)</span>
				<input class="input" type="number" bind:value={hours} required min="0.5" max="200" step="0.5" inputmode="decimal" />
			</label>
			<fieldset class="field">
				<legend class="label">Difficulty · {LEVELS[difficulty - 1]}</legend>
				<div class="levels">
					{#each LEVELS as l, i (l)}
						<label title={l}><input type="radio" name="difficulty" value={i + 1} bind:group={difficulty} aria-label={l} /><i class:on={i < difficulty}></i></label>
					{/each}
				</div>
			</fieldset>
		</div>

		<label class="field">
			<span class="label">Notes <em>(optional)</em></span>
			<textarea class="input" bind:value={notes} rows="2" maxlength="500" placeholder="Chapters 1–4, bring a calculator"></textarea>
		</label>

		<footer>
			{#if item}
				<div class="item-acts">
					{#if item.done_at}
						<button type="button" class="btn btn-ghost" onclick={reopen}>Reopen</button>
					{:else}
						<button type="button" class="btn btn-ghost" onclick={markDone}><Icon name="check" size={15} />Mark done</button>
					{/if}
					<button type="button" class="btn btn-ghost danger" onclick={remove}><Icon name="trash" size={15} />Delete</button>
				</div>
			{:else}
				<a class="btn btn-ghost hint" href="/import" onclick={close}><Icon name="import" size={15} />Import a whole syllabus</a>
			{/if}
			<button type="button" class="btn" onclick={close}>Cancel</button>
			<button class="btn btn-primary" disabled={saving}>
				{item ? (saving ? 'Saving…' : 'Save') : saving ? 'Adding…' : 'Add to plan'}
			</button>
		</footer>
	</form>
</dialog>

<style>
	.sheet {
		width: min(540px, 100%);
		max-width: 100%;
		max-height: min(92dvh, 860px);
		margin: auto auto 0;
		padding: 0;
		border: 1px solid var(--line-strong);
		border-bottom: 0;
		border-radius: 16px 16px 0 0;
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-pop);
	}
	.sheet[open] {
		animation: up 0.45s var(--ease-out-expo);
	}
	.sheet::backdrop {
		background: var(--overlay);
		animation: fade 0.3s ease-out;
	}
	@media (min-width: 720px) {
		.sheet {
			margin: 12vh auto auto;
			border-bottom: 1px solid var(--line-strong);
			border-radius: 14px;
		}
		.sheet[open] {
			animation: pop 0.35s var(--ease-out-expo);
		}
	}
	@keyframes up {
		from {
			transform: translateY(40px);
			opacity: 0.4;
		}
	}
	@keyframes pop {
		from {
			transform: translateY(8px) scale(0.98);
			opacity: 0;
		}
	}
	@keyframes fade {
		from {
			opacity: 0;
		}
	}

	form {
		padding: 16px 18px calc(16px + env(safe-area-inset-bottom));
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin: -2px -6px -4px 0;
	}
	h2 {
		margin: 0;
		font-size: 15px;
		font-weight: 600;
	}
	.title {
		border: 0;
		border-bottom: 1px solid var(--line);
		padding: 6px 0 12px;
		background: none;
		color: var(--text);
		font: inherit;
		font-size: 18px;
		font-weight: 500;
		letter-spacing: -0.015em;
	}
	.title::placeholder {
		color: var(--faint);
	}
	.title:focus-visible {
		outline: none;
		border-bottom-color: var(--accent-text);
	}

	.two {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 12px;
	}
	.wide {
		grid-column: 1 / -1;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 5px;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}
	legend {
		padding: 0;
		margin-bottom: 5px;
	}
	em {
		font-style: normal;
		color: var(--faint);
	}
	textarea {
		resize: vertical;
	}

	/* segmented kind picker */
	.seg {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		padding: 3px;
		border: 1px solid var(--line);
		border-radius: 9px;
		background: var(--bg);
	}
	.seg label {
		flex: 1 1 auto;
	}
	.seg input,
	.levels input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.seg span {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 30px;
		padding: 0 10px;
		border-radius: 6px;
		color: var(--muted);
		font-size: 13px;
		font-weight: 500;
		text-transform: capitalize;
		cursor: pointer;
		transition:
			background-color 0.15s ease-out,
			color 0.15s ease-out;
	}
	.seg span:hover {
		color: var(--text);
	}
	.seg input:checked + span {
		background: var(--raised);
		color: var(--text);
		box-shadow: inset 0 0 0 1px var(--line-strong);
	}
	.seg input:focus-visible + span,
	.levels input:focus-visible + i {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}

	.levels {
		display: flex;
		gap: 4px;
		height: 40px;
		align-items: center;
	}
	.levels label {
		flex: 1;
		cursor: pointer;
		padding: 10px 0;
	}
	.levels i {
		display: block;
		height: 8px;
		border-radius: 4px;
		background: var(--line-strong);
		transition: background-color 0.2s var(--ease-out-expo);
	}
	.levels i.on {
		background: var(--text);
	}

	footer {
		display: flex;
		align-items: center;
		gap: 8px;
		padding-top: 12px;
		border-top: 1px solid var(--line);
	}
	.progress {
		margin: -8px 0 0;
		font-size: 12.5px;
		color: var(--muted);
	}
	.item-acts {
		display: flex;
		gap: 2px;
		margin-right: auto;
		margin-left: -10px;
	}
	.item-acts .btn {
		padding: 0 10px;
	}
	.danger:hover {
		color: var(--danger);
		background: var(--danger-wash);
	}
	.hint {
		margin-right: auto;
		margin-left: -10px;
		font-size: 13px;
	}
	@media (max-width: 480px) {
		.hint {
			display: none;
		}
		footer .btn {
			flex: 1;
			height: 40px;
		}
	}
</style>
