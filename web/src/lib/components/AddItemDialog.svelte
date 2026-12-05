<script lang="ts">
	import { kindLabel } from '#lib/labels.js';
	import { m } from '#lib/paraglide/messages.js';
	import { untrack } from 'svelte';
	import { data } from '#lib/state/data.svelte.js';
	import { act, notify, ui } from '#lib/state/ui.svelte.js';
	import { record } from '#lib/state/history.js';
	import { addDays, fmtMinutes, localDate, MAX_DUE_DAYS } from '#lib/date.js';
	import type { Kind } from '#lib/engine/index.js';
	import Icon from './Icon.svelte';
	import Select from './Select.svelte';

	const KINDS: Kind[] = ['exam', 'assignment', 'reading', 'project', 'other'];
	const LEVELS = [m.item_level_light(), m.item_level_easy(), m.item_level_medium(), m.item_level_hard(), m.item_level_hardest()];
	const NEW = '__new';
	const NEW_BRANCH = '__new_branch';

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
	// git-shaped extras: a branch (lane of work), what it waits on, and its subtasks
	let branchId = $state('');
	let branchName = $state('');
	let waits = $state<string[]>([]);
	let subTitle = $state('');
	let subHours = $state(1);

	const creating = $derived(courseId === NEW);
	// One sheet for both: empty to add, filled in to edit an existing item.
	const item = $derived(ui.editing ? data.itemById.get(ui.editing) : undefined);
	const open = $derived(ui.adding || !!item);
	const logged = $derived(item ? (data.loggedByItem.get(item.id) ?? 0) : 0);
	const kids = $derived(item ? data.items.filter((i) => i.parent_id === item.id) : []);
	const isSubtask = $derived(!!item?.parent_id);
	const branches = $derived(creating ? [] : data.branches.filter((b) => b.course_id === courseId));
	/** What this item waits on: saved for an existing item, picked so far for a new one. */
	const waitingOn = $derived(item ? data.deps.filter((d) => d.item_id === item.id).map((d) => d.depends_on) : waits);
	/** What it could still wait on: open items, not itself or its own pieces, and nothing that would make a loop. */
	const canWaitOn = $derived(
		data.items.filter(
			(i) =>
				!i.done_at &&
				!waitingOn.includes(i.id) &&
				i.id !== item?.id &&
				i.id !== item?.parent_id &&
				i.parent_id !== item?.id &&
				!(item && data.waitsOn(i.id, item.id))
		)
	);
	const waitTitle = (id: string) => data.itemById.get(id)?.title ?? '';
	const kidMinutes = (id: string) => data.itemById.get(id)?.est_minutes ?? 0;

	function close() {
		ui.adding = false;
		ui.editing = null;
	}

	function reset() {
		code = name = '';
		branchName = subTitle = '';
		subHours = 1;
		waits = [];
		branchId = item?.branch_id ?? '';
		logHours = 1;
		finishes = false;
		if (item) {
			const at = new Date(item.due_at);
			title = item.title;
			courseId = item.course_id ?? '';
			notes = item.notes ?? '';
			kind = item.kind;
			due = localDate(at);
			time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
			hours = Math.round((item.est_minutes / 60) * 2) / 2 || 0.5;
			difficulty = item.difficulty;
			return;
		}
		const p = ui.prefill;
		ui.prefill = null;
		title = p?.title ?? '';
		notes = '';
		courseId = p?.courseId ?? data.courses[0]?.id ?? NEW;
		kind = p?.kind ?? 'assignment';
		due = p?.due ?? addDays(data.today, 7);
		time = '23:59';
		hours = p?.minutes ? Math.round((p.minutes / 60) * 2) / 2 || 0.5 : 2;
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
		const at = new Date().toISOString();
		void data.updateItem(id, { done_at: at });
		close();
		act(m.item_marked_done_toast({ title: t }), { undo: () => data.updateItem(id, { done_at: null }), redo: () => data.updateItem(id, { done_at: at }) });
	}
	// Log real study time: more than planned gets you ahead (the plan shrinks), and
	// "this finishes it" closes the item even if it took less than estimated.
	let logHours = $state(1);
	let finishes = $state(false);
	function logTime() {
		if (!item || !(logHours > 0)) return;
		const { id, title: t } = item;
		const minutes = Math.round(logHours * 60);
		const day = data.today;
		let logId = data.logWork(id, minutes, day);
		const at = new Date().toISOString();
		const closes = finishes;
		if (closes) void data.updateItem(id, { done_at: at });
		close();
		act((closes ? m.item_logged_done_toast : m.item_logged_toast)({ time: fmtMinutes(minutes), title: t }), {
			undo: () => {
				void data.unlog(logId);
				if (closes) void data.updateItem(id, { done_at: null });
			},
			redo: () => {
				logId = data.logWork(id, minutes, day);
				if (closes) void data.updateItem(id, { done_at: at });
			}
		});
	}

	function reopen() {
		if (!item) return;
		void data.updateItem(item.id, { done_at: null });
		close();
	}
	function remove() {
		if (!item) return;
		const question = logged ? m.item_delete_confirm_logged({ title: item.title, time: fmtMinutes(logged) }) : m.item_delete_confirm({ title: item.title });
		if (!confirm(question)) return;
		const t = item.title;
		const undo = data.snapshot(item.id);
		void data.deleteItem(item.id);
		close();
		if (undo) act(m.item_deleted_toast({ title: t }), { undo: () => data.restore(undo), redo: () => data.deleteItem(undo.items[0].id) });
		else notify(m.item_deleted_toast({ title: t }));
	}

	function addSubtask() {
		if (!item || !subTitle.trim() || !(subHours > 0)) return;
		data.addSubtask(item.id, subTitle, Math.round(subHours * 60));
		subTitle = '';
	}
	function wait(id: string) {
		if (!id) return;
		if (item) void data.addDep(item.id, id);
		else waits = [...waits, id];
	}
	function stopWaiting(id: string) {
		if (item) void data.removeDep(item.id, id);
		else waits = waits.filter((w) => w !== id);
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
			const branch =
				branchId === NEW_BRANCH && cid ? (branchName.trim() ? data.addBranch(cid, branchName) : null) : branches.some((b) => b.id === branchId) ? branchId : null;
			const fields = {
				course_id: cid || null,
				kind,
				title: title.trim(),
				due_at: new Date(`${due}T${time || '23:59'}`).toISOString(),
				// with subtasks the hours are theirs: the parent's total is kept in step by the store
				est_minutes: item && kids.length ? item.est_minutes : Math.round(hours * 60),
				difficulty,
				notes: notes.trim() || null,
				branch_id: branch
			};
			if (item) {
				const { id } = item;
				const was = Object.fromEntries(Object.keys(fields).map((k) => [k, item![k as keyof typeof fields]]));
				void data.updateItem(id, fields);
				// quiet: no toast for what the sheet itself just showed, but Ctrl+Z takes it back
				record({ label: m.item_edited_label({ title: fields.title }), undo: () => data.updateItem(id, was), redo: () => data.updateItem(id, fields) });
			} else {
				const id = crypto.randomUUID();
				const after = [...waits];
				const make = () => {
					void data.addItems([{ ...fields, id }]);
					for (const w of after) void data.addDep(id, w);
				};
				make();
				record({ label: m.item_added_label({ title: fields.title }), undo: () => data.deleteItem(id), redo: make });
			}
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
			<h2 id="add-h">{item ? m.item_edit() : m.item_new()}</h2>
			<button type="button" class="btn btn-ghost icon-btn" aria-label={m.common_close()} onclick={close}><Icon name="x" size={16} /></button>
		</header>
		<div class="body">
		{#if item}
			<p class="progress num">
				{#if item.done_at}{m.item_marked_done()}{:else}{m.item_logged_of({ logged: fmtMinutes(logged), total: fmtMinutes(item.est_minutes) })}{/if}
			</p>
			{#if !item.done_at}
				<!-- a nested form would be invalid, so this is a group with its own button -->
				<div class="log" role="group" aria-label={m.item_log_time()}>
					<span class="label">{m.item_log_time()}</span>
					<div class="log-row">
						<span class="hrs"
							><input class="input" type="number" bind:value={logHours} min="0.25" max="24" step="0.25" inputmode="decimal" aria-label={m.item_hours_worked()} /></span
						>
						<label class="fin"><input type="checkbox" bind:checked={finishes} />{m.item_finishes()}</label>
						<button type="button" class="btn" onclick={logTime} disabled={!(logHours > 0)}>{m.item_log()}</button>
					</div>
					<p class="hint-text">{m.item_log_hint()}</p>
				</div>
			{/if}
		{/if}

		<input class="title" bind:value={title} required maxlength="120" placeholder={m.item_title_placeholder()} autocomplete="off" aria-label={m.item_title()} />

		<div class="two">
			<label class="field" class:wide={!creating}>
				<span class="label">{m.item_course()}</span>
				<Select
					bind:value={courseId}
					ariaLabel={m.item_course()}
					options={[{ value: '', label: m.course_none() }, ...data.courses.map((c) => ({ value: c.id, label: c.name, course: c })), { value: NEW, label: m.item_new_course() }]}
				/>
			</label>
			{#if creating}
				<label class="field">
					<span class="label">{m.item_course_code()}</span>
					<input class="input" bind:value={code} required maxlength="24" placeholder="MATH 221" autocomplete="off" />
				</label>
				<label class="field wide">
					<span class="label">{m.item_course_name()} <em>{m.item_optional()}</em></span>
					<input class="input" bind:value={name} maxlength="80" placeholder={m.item_course_name_placeholder()} autocomplete="off" />
				</label>
			{/if}
		</div>

		{#if !creating && courseId}
			<div class="two">
				<label class="field" class:wide={branchId !== NEW_BRANCH}>
					<span class="label">{m.item_branch()}</span>
					<Select
						bind:value={branchId}
						ariaLabel={m.item_branch()}
						options={[{ value: '', label: m.item_branch_main() }, ...branches.map((b) => ({ value: b.id, label: b.name })), { value: NEW_BRANCH, label: m.item_branch_new() }]}
					/>
				</label>
				{#if branchId === NEW_BRANCH}
					<label class="field">
						<span class="label">{m.item_branch_name()}</span>
						<input class="input" bind:value={branchName} required maxlength="40" autocomplete="off" />
					</label>
				{/if}
			</div>
		{/if}

		<fieldset class="field">
			<legend class="label">{m.item_kind()}</legend>
			<div class="seg">
				{#each KINDS as k (k)}
					<label><input type="radio" name="kind" value={k} bind:group={kind} /><span>{kindLabel(k)}</span></label>
				{/each}
			</div>
		</fieldset>

		<div class="two">
			<label class="field">
				<span class="label">{kind === 'exam' ? m.item_exam_date() : m.item_due_date()}</span>
				<input class="input" type="date" bind:value={due} required min={item ? undefined : data.today} max={addDays(data.today, MAX_DUE_DAYS)} />
			</label>
			<label class="field">
				<span class="label">{m.item_time()}</span>
				<input class="input" type="time" bind:value={time} />
			</label>
		</div>

		<div class="two">
			<label class="field">
				<span class="label">{m.item_hours()}</span>
				{#if kids.length}
					<input class="input" value={Math.round(((item?.est_minutes ?? 0) / 60) * 100) / 100} readonly aria-describedby="sum-h" />
					<span id="sum-h" class="hint-text">{m.item_hours_sum()}</span>
				{:else}
					<input class="input" type="number" bind:value={hours} required min="0.5" max="200" step="0.5" inputmode="decimal" />
				{/if}
			</label>
			<fieldset class="field">
				<legend class="label">{m.item_difficulty({ level: LEVELS[difficulty - 1] })}</legend>
				<div class="levels">
					{#each LEVELS as l, i (l)}
						<label title={l}><input type="radio" name="difficulty" value={i + 1} bind:group={difficulty} aria-label={l} /><i class:on={i < difficulty}></i></label>
					{/each}
				</div>
			</fieldset>
		</div>

		<fieldset class="field">
			<legend class="label">{m.item_waits()}</legend>
			{#if waitingOn.length}
				<ul class="chips">
					{#each waitingOn as w (w)}
						<li>
							<span>{waitTitle(w)}</span>
							<button type="button" class="x" aria-label={m.item_waits_remove({ title: waitTitle(w) })} onclick={() => stopWaiting(w)}><Icon name="x" size={12} /></button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="hint-text">{m.item_waits_none()}</p>
			{/if}
			{#if canWaitOn.length}
				<Select
					value=""
					ariaLabel={m.item_waits_add()}
					onchange={wait}
					options={[{ value: '', label: m.item_waits_add(), disabled: true }, ...canWaitOn.map((c) => ({ value: c.id, label: c.title, course: data.courseById.get(c.course_id) }))]}
				/>
			{/if}
			{#if item && waitingOn.length}
				<label class="fin"><input type="checkbox" checked={item.unblocked} onchange={(e) => data.bringAlong(item.id, e.currentTarget.checked)} />{m.item_bring_along()}</label>
				<p class="hint-text">{m.item_bring_along_help()}</p>
			{/if}
		</fieldset>

		{#if item && !isSubtask}
			<fieldset class="field">
				<legend class="label">{m.item_subtasks()}</legend>
				<p class="hint-text">{m.item_subtasks_help()}</p>
				{#if kids.length}
					<ul class="subs">
						{#each kids as k (k.id)}
							<li>
								<span class="st">{k.title}</span>
								<span class="num">{fmtMinutes(kidMinutes(k.id))}</span>
								<button type="button" class="btn btn-ghost icon-btn" aria-label={m.item_subtask_remove({ title: k.title })} onclick={() => data.deleteItem(k.id)}><Icon name="x" size={14} /></button>
							</li>
						{/each}
					</ul>
				{/if}
				<div class="sub-add">
					<input
						class="input"
						bind:value={subTitle}
						placeholder={m.item_subtask_placeholder()}
						aria-label={m.item_subtask_title()}
						maxlength="120"
						autocomplete="off"
						onkeydown={(e) => {
							if (e.key !== 'Enter') return;
							e.preventDefault();
							addSubtask();
						}}
					/>
					<span class="hrs"><input class="input" type="number" bind:value={subHours} min="0.25" max="200" step="0.25" inputmode="decimal" aria-label={m.item_subtask_hours()} /></span>
					<button type="button" class="btn" onclick={addSubtask} disabled={!subTitle.trim() || !(subHours > 0)}>{m.item_subtask_add()}</button>
				</div>
			</fieldset>
		{/if}

		<label class="field">
			<span class="label">{m.item_notes()} <em>{m.item_optional()}</em></span>
			<textarea class="input" bind:value={notes} rows="2" maxlength="500" placeholder={m.item_notes_placeholder()}></textarea>
		</label>
		</div>

		<footer>
			{#if item}
				<div class="item-acts">
					{#if item.done_at}
						<button type="button" class="btn btn-ghost" onclick={reopen}>{m.item_reopen()}</button>
					{:else}
						<button type="button" class="btn btn-ghost" onclick={markDone}><Icon name="check" size={15} />{m.item_mark_done()}</button>
					{/if}
					<button type="button" class="btn btn-ghost danger" onclick={remove}><Icon name="trash" size={15} />{m.common_delete()}</button>
				</div>
			{:else}
				<a class="btn btn-ghost hint" href="/import" onclick={close}><Icon name="import" size={15} />{m.item_import_syllabus()}</a>
			{/if}
			<button type="button" class="btn" onclick={close}>{m.common_cancel()}</button>
			<button class="btn btn-primary" disabled={saving}>
				{item ? (saving ? m.item_saving() : m.common_save()) : saving ? m.item_adding() : m.item_add()}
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
		overflow: hidden;
		border: 1px solid var(--line-strong);
		border-bottom: 0;
		border-radius: 16px 16px 0 0;
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-pop);
	}
	.sheet[open] {
		/* only while open: a display on the closed dialog would override the browser hiding it */
		display: flex;
		flex-direction: column;
		animation: up 0.45s var(--ease-out-expo);
	}
	.sheet::backdrop {
		background: var(--overlay);
		animation: fade 0.3s ease-out;
	}
	@media (min-width: 720px) {
		.sheet {
			/* 12vh above it, and room below, so the footer is never off screen */
			max-height: min(calc(100dvh - 12vh - 24px), 860px);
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
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
	}
	header {
		flex: none;
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 12px 12px 10px 18px;
		border-bottom: 1px solid var(--line);
	}
	/* the only part that scrolls; soft shadows at its edges show when there's more above or below */
	.body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 14px 18px 16px;
		display: flex;
		flex-direction: column;
		gap: 14px;
		background:
			linear-gradient(var(--surface) 30%, transparent) top / 100% 28px no-repeat local,
			linear-gradient(transparent, var(--surface) 70%) bottom / 100% 28px no-repeat local,
			radial-gradient(farthest-side at 50% 0, rgb(0 0 0 / 0.3), transparent) top / 100% 12px no-repeat scroll,
			radial-gradient(farthest-side at 50% 100%, rgb(0 0 0 / 0.3), transparent) bottom / 100% 12px no-repeat scroll,
			var(--surface);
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
		flex: none;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 12px 18px calc(12px + env(safe-area-inset-bottom));
		border-top: 1px solid var(--line);
		background: var(--surface);
	}
	.progress {
		margin: -8px 0 0;
		font-size: 12.5px;
		color: var(--muted);
	}
	.log {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 12px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--bg);
	}
	.log-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}
	.hrs {
		position: relative;
		width: 96px;
	}
	.hrs .input {
		padding-right: 24px;
		appearance: textfield;
	}
	.hrs::after {
		content: 'h';
		position: absolute;
		right: 10px;
		top: 50%;
		transform: translateY(-50%);
		color: var(--muted);
		pointer-events: none;
	}
	.fin {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 13.5px;
		cursor: pointer;
	}
	.fin input {
		accent-color: var(--accent);
		width: 15px;
		height: 15px;
	}
	.log .btn {
		margin-left: auto;
	}
	.hint-text {
		margin: 0;
		font-size: 12px;
		color: var(--muted);
	}
	.chips,
	.subs {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.chips li {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		max-width: 100%;
		padding: 3px 4px 3px 10px;
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		background: var(--bg);
		font-size: 13px;
	}
	.chips li span {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.x {
		display: inline-flex;
		padding: 4px;
		border: 0;
		border-radius: 50%;
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.x:hover {
		background: var(--hover);
		color: var(--text);
	}
	.subs {
		flex-direction: column;
		gap: 0;
	}
	.subs li {
		display: grid;
		grid-template-columns: 1fr auto auto;
		align-items: center;
		gap: 8px;
		min-height: 38px;
		border-top: 1px solid var(--line);
	}
	.st {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.sub-add {
		display: flex;
		gap: 8px;
		align-items: center;
	}
	.sub-add > .input {
		flex: 1;
		min-width: 0;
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
