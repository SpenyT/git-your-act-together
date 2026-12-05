<script lang="ts">
	import { kindLabel } from '#lib/labels.js';
	import { m } from '#lib/paraglide/messages.js';
	import { untrack } from 'svelte';
	import { data } from '#lib/state/data.svelte.js';
	import { vault } from '#lib/state/vault.svelte.js';
	import { validateImport, type Kind } from '#lib/engine/index.js';
	import { addSub, addWait, importPrompt, issueMessage, knownOf, mineOf, mineRefs, moveSub, newProjects, newRow, PRESETS, rowMinutes, toReviewRows, toSave, type Parts, type ReviewRow, type ReviewSub, type Scenario } from '#lib/import.js';
	import { projectColor } from '#lib/color.js';
	import { addDays, fmtMinutes } from '#lib/date.js';
	import { notify, warn } from '#lib/state/ui.svelte.js';
	import ReviewWaits from '#lib/components/ReviewWaits.svelte';
	import { smoothHeight } from '#lib/animate.js';
	import Icon from '#lib/components/Icon.svelte';
	import Select from '#lib/components/Select.svelte';

	const KINDS: Kind[] = ['exam', 'assignment', 'reading', 'project', 'other'];
	const kindOptions = $derived(KINDS.map((k) => ({ value: k, label: kindLabel(k)[0].toLocaleUpperCase() + kindLabel(k).slice(1) })));
	const LEVELS = [m.item_level_light(), m.item_level_easy(), m.item_level_medium(), m.item_level_hard(), m.item_level_hardest()].map((l, i) => `${i + 1} · ${l}`);
	const levelOptions = LEVELS.map((label, i) => ({ value: i + 1, label }));
	const norm = (s: string) => s.trim().toLowerCase();

	// 0. What is being imported: a scenario sets the parts of the prompt, which stay switchable
	const SCENARIOS: Scenario[] = ['syllabus', 'exam', 'problems', 'project'];
	const names = $derived<Record<Scenario, { title: string; text: string }>>({
		syllabus: { title: m.imp_scn_syllabus(), text: m.imp_scn_syllabus_d() },
		exam: { title: m.imp_scn_exam(), text: m.imp_scn_exam_d() },
		problems: { title: m.imp_scn_problems(), text: m.imp_scn_problems_d() },
		project: { title: m.imp_scn_project(), text: m.imp_scn_project_d() }
	});
	const PARTS: { key: keyof Parts; label: () => string }[] = [
		{ key: 'subtasks', label: m.imp_part_subtasks },
		{ key: 'waits', label: m.imp_part_waits },
		{ key: 'branches', label: m.imp_part_branches },
		{ key: 'difficulty', label: m.imp_part_difficulty },
		{ key: 'notes', label: m.imp_part_notes },
		{ key: 'mine', label: m.imp_part_mine }
	];
	let manual = $state(false); // no AI: the review starts empty and is filled in by hand
	let scenario = $state<Scenario>('syllabus');
	// with encryption on, listing the student's titles in a prompt would carry them off the device in plain text
	let parts = $state<Parts>({ ...PRESETS.syllabus, mine: vault.status !== 'on' });
	let project = $state('');
	let target = $state('');
	let date = $state('');
	function choose(s: Scenario) {
		manual = false;
		scenario = s;
		parts = { ...PRESETS[s], mine: parts.mine };
	}
	const aboutOne = $derived(scenario !== 'syllabus');
	const targetLabel = $derived(scenario === 'exam' ? m.imp_scn_target_exam() : scenario === 'problems' ? m.imp_scn_target_problems() : m.imp_scn_target_project());
	const dateLabel = $derived(scenario === 'exam' ? m.imp_scn_date_exam() : m.imp_scn_date_problems());

	// 1. The prompt
	// the student's open items by the short refs the prompt gives them; a reply can add subtasks to them or wait for them
	const refs = $derived(mineRefs(data.items));
	const prompt = $derived(importPrompt(data.today, { scenario, parts, project: project.trim(), target: target.trim(), date, mine: mineOf(data.projects, refs) }));
	let promptEl: HTMLPreElement;
	let copied = $state(false);
	async function copy() {
		try {
			await navigator.clipboard.writeText(prompt);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			// Clipboard blocked: select the text so Ctrl/Cmd+C works.
			getSelection()?.selectAllChildren(promptEl);
		}
	}

	// 2. The reply, validated in WASM on every keystroke
	let text = $state('');
	const result = $derived(text.trim() ? validateImport(text, knownOf(refs)) : null);
	const found = $derived(result?.projects.reduce((s, c) => s + c.items.length, 0) ?? 0);

	// 3. Editable review rows, rebuilt whenever the pasted reply changes
	let rows = $state<ReviewRow[]>([]);
	$effect(() => {
		const r = result;
		rows = r ? untrack(() => toReviewRows(r, data.projects, data.items, refs)) : [];
	});
	const chosen = $derived(rows.filter((r) => r.include));
	const totalMin = $derived(chosen.reduce((s, r) => s + rowMinutes(r), 0));
	const titleOfRef = (ref: string) =>
		rows.find((r) => r.ref === ref)?.title ?? rows.flatMap((r) => r.subtasks).find((s) => s.ref === ref)?.title ?? refs.get(ref)?.title ?? ref;
	const groups = $derived.by(() => {
		const m = new Map<string, { code: string; name: string; existing: boolean; color: string | null; rows: ReviewRow[] }>();
		for (const r of rows) {
			const g = m.get(norm(r.code));
			if (g) g.rows.push(r);
			else {
				const project = r.existingProjectId ? data.projectById.get(r.existingProjectId) : undefined;
				m.set(norm(r.code), {
					code: r.code,
					name: r.projectName,
					existing: !!r.existingProjectId,
					color: project ? projectColor(project.color) : null,
					rows: [r]
				});
			}
		}
		return [...m.values()];
	});

	// ---- editing the review: project, waits, subtasks, rows
	const projectOptions = $derived.by(() => {
		const list = new Map<string, { code: string; name: string; id: string | null }>();
		for (const c of data.projects) if (!c.archived) list.set(norm(c.code), { code: c.code, name: c.name, id: c.id });
		for (const r of rows) if (!list.has(norm(r.code))) list.set(norm(r.code), { code: r.code, name: r.projectName, id: r.existingProjectId });
		return [...list.values()];
	});
	const projectSelect = $derived(projectOptions.map((c) => ({ value: c.code, label: c.name && c.name !== c.code ? `${c.code} · ${c.name}` : c.code })));
	function moveTo(r: ReviewRow, code: string) {
		const c = projectOptions.find((x) => x.code === code);
		if (!c) return;
		[r.projectName, r.existingProjectId, r.duplicate] = [c.name, c.id, false]; // the duplicate check was against the old project
	}

	/** What `owner` could still wait for: other rows and their subtasks (not its own item or subtasks), and your own items. */
	function targets(owner: ReviewRow | ReviewSub, parent?: ReviewRow) {
		const home = parent ?? (owner as ReviewRow);
		const out: { value: string; label: string; group: string }[] = [];
		const has = (ref: string | null) => !!ref && owner.after.includes(ref);
		for (const r of rows) {
			const mine = r === home;
			if (!mine && !has(r.ref)) out.push({ value: `r:${r.key}`, label: `${r.code} · ${r.title || m.imp_untitled()}`, group: m.imp_wait_this() });
			for (const s of r.subtasks) if (s !== owner && !(mine && !parent) && !has(s.ref)) out.push({ value: `s:${s.key}`, label: `↳ ${s.title || m.imp_untitled()}`, group: m.imp_wait_this() });
		}
		for (const [ref, i] of refs) if (!has(ref) && i.id !== home.existingItemId) out.push({ value: `k:${ref}`, label: `${data.projectById.get(i.project_id)?.code ?? ''} · ${i.title}`, group: m.imp_wait_mine() });
		return out;
	}
	function addTo(owner: ReviewRow | ReviewSub, value: string) {
		const id = value.slice(2);
		const target = value[0] === 'k' ? id : value[0] === 'r' ? rows.find((r) => r.key === id) : rows.flatMap((r) => r.subtasks).find((s) => s.key === id);
		if (target && addWait(rows, owner, target) === 'loop') warn(m.imp_wait_loop());
	}
	const dropWait = (owner: ReviewRow | ReviewSub, ref: string) => owner.after.splice(owner.after.indexOf(ref), 1);

	function removeRow(r: ReviewRow) {
		const at = rows.indexOf(r);
		if (at < 0) return;
		rows.splice(at, 1);
		notify(m.imp_row_removed({ title: r.title || m.imp_untitled() }), () => rows.splice(Math.min(at, rows.length), 0, r));
	}
	const addItem = (code: string) => {
		const c = projectOptions.find((x) => x.code === code);
		if (c) rows.push(newRow(c, addDays(data.today, 7)));
	};
	// by hand: a project of yours that isn't in the review yet, or a new one
	let pickProject = $state('');
	let newCode = $state('');
	let newName = $state('');
	const notYet = $derived(projectOptions.filter((c) => c.id && !rows.some((r) => norm(r.code) === norm(c.code))));
	function addNewProject() {
		const code = newCode.trim();
		if (!code) return;
		const mine = data.projects.find((c) => norm(c.code) === norm(code));
		rows.push(newRow(mine ? { code: mine.code, name: mine.name, id: mine.id } : { code, name: newName.trim() || code, id: null }, addDays(data.today, 7)));
		[newCode, newName] = ['', ''];
	}

	let saving = $state(false);
	let done = $state<{ items: number; projects: number } | null>(null);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		saving = true;
		try {
			const ids = new Map(data.projects.map((c) => [norm(c.code), c.id]));
			const create = newProjects(rows).map((c) => ({ ...c, id: crypto.randomUUID() }));
			for (const c of create) ids.set(norm(c.code), c.id);
			// Items reference their project, so new projects are saved first.
			if (create.length) {
				await data.addProjects(create);
				if (data.error) return;
			}
			const picked = chosen;
			// branches are made on the way (a branch that exists is reused), items follow, then the waits
			const lanes = new Map<string, string>();
			const branchId = (code: string, name: string) => {
				const key = `${norm(code)}|${norm(name)}`;
				if (!lanes.has(key)) lanes.set(key, data.addBranch(ids.get(norm(code))!, name));
				return lanes.get(key)!;
			};
			const { items, waits } = toSave(rows, (code) => ids.get(norm(code))!, branchId, new Map([...refs].map(([ref, i]) => [ref, i.id])));
			await data.addItems(items);
			if (data.error) return;
			await data.addDeps(waits);
			if (data.error) return;
			done = { items: picked.length, projects: new Set(picked.map((r) => norm(r.code))).size };
			text = '';
			if (manual) rows = [];
		} finally {
			saving = false;
		}
	}
</script>

<svelte:head><title>{m.imp_title()}</title></svelte:head>

<div class="app-page">
	<header class="ph">
		<h1>{m.imp_h1()}</h1>
		<p class="sub">{m.imp_sub()}</p>
	</header>

	{#if done}
		<section class="card done" role="status">
			<span class="ok"><Icon name="check" size={18} /></span>
			<div class="dt">
				<h2>{m.imp_added({ count: done.items, projects: m.imp_projects({ count: done.projects }) })}</h2>
				<p>{m.imp_in_plan()}</p>
			</div>
			<a class="btn btn-primary" href="/">{m.imp_see_today()}</a>
			<a class="btn" href="/timeline">{m.imp_open_timeline()}</a>
		</section>
	{/if}

	<section class="card scn" aria-labelledby="s0" use:smoothHeight={{ clip: true }}>
		<div class="sh"><h2 id="s0">{m.imp_scn_h()}</h2></div>
		<p class="help">{m.imp_scn_help()}</p>
		<div class="cards" role="radiogroup" aria-labelledby="s0">
			{#each SCENARIOS as s (s)}
				<label class="pick">
					<input type="radio" name="scenario" value={s} checked={!manual && scenario === s} onchange={() => choose(s)} />
					<b>{names[s].title}</b><span>{names[s].text}</span>
				</label>
			{/each}
			<label class="pick">
				<input type="radio" name="scenario" value="manual" checked={manual} onchange={() => (manual = true)} />
				<b>{m.imp_scn_manual()}</b><span>{m.imp_scn_manual_d()}</span>
			</label>
		</div>
		{#if aboutOne && !manual}
			<div class="about">
				<label class="f"><span>{m.imp_scn_code()}</span><input class="input" bind:value={project} list="known-codes" maxlength="24" placeholder="MATH 221" autocomplete="off" /></label>
				<label class="f wide"><span>{targetLabel}</span><input class="input" bind:value={target} maxlength="120" autocomplete="off" /></label>
				<label class="f"><span>{dateLabel}</span><input class="input" type="date" bind:value={date} /></label>
				<datalist id="known-codes">{#each data.projects as c (c.id)}<option value={c.code}></option>{/each}</datalist>
			</div>
		{/if}
		{#if !manual && parts.mine && vault.status === 'on'}<p class="note" role="note">{m.imp_mine_note()}</p>{/if}
		<fieldset class="parts" hidden={manual}>
			<legend>{m.imp_part_h()}</legend>
			{#each PARTS as p (p.key)}
				<label class="chk"><input type="checkbox" bind:checked={parts[p.key]} />{p.label()}</label>
			{/each}
		</fieldset>
	</section>

	<div class="steps" hidden={manual} use:smoothHeight={{ clip: true }}>
		<section class="card step" aria-labelledby="s1">
			<div class="sh"><span class="n">1</span><h2 id="s1">{m.imp_s1()}</h2></div>
			<p class="help">{m.imp_s1_help()}</p>
			<pre class="prompt" tabindex="-1" bind:this={promptEl}>{prompt}</pre>
			<button class="btn btn-primary copy" onclick={copy}>
				<Icon name={copied ? 'check' : 'copy'} size={16} />{copied ? m.imp_copied() : m.imp_copy()}
			</button>
		</section>

		<section class="card step" aria-labelledby="s2">
			<div class="sh"><span class="n">2</span><h2 id="s2">{m.imp_s2()}</h2></div>
			<p class="help">{m.imp_s2_help()}</p>
			<textarea
				class="input reply"
				bind:value={text}
				placeholder={m.imp_reply_placeholder()}
				spellcheck="false"
				aria-describedby="reply-status"
			></textarea>
			<p id="reply-status" class="status" aria-live="polite">
				{#if !result}
					<span class="muted">{m.imp_waiting()}</span>
				{:else if found && !result.errors.length}
					<span class="good"><Icon name="check" size={14} />{m.imp_found({ items: m.imp_items({ count: found }), projects: m.imp_projects({ count: result.projects.length }) })}</span>
				{:else if found}
					<span class="warn">{m.imp_found_partial({ items: m.imp_items({ count: found }), count: result.errors.length })}</span>
				{:else}
					<span class="bad">{issueMessage(result.errors[0])}</span>
				{/if}
			</p>
		</section>
	</div>

	{#if rows.length || manual}
		<form class="card review" onsubmit={submit} aria-labelledby="s3" use:smoothHeight={{ clip: true }}>
			<div class="card-h">
				<div class="sh"><span class="n">3</span><h2 id="s3">{m.imp_s3()}</h2></div>
				<span class="meta">{m.imp_selected({ chosen: chosen.length, total: rows.length, time: fmtMinutes(totalMin) })}</span>
			</div>

			{#if manual}
				<div class="addproject">
					<span class="projectpick"><Select bind:value={pickProject} ariaLabel={m.imp_manual_pick()} options={[{ value: '', label: m.imp_manual_pick(), disabled: true }, ...notYet.map((c) => ({ value: c.code, label: c.name && c.name !== c.code ? `${c.code} · ${c.name}` : c.code }))]} onchange={(code) => { addItem(code); pickProject = ''; }} /></span>
					<input class="input" bind:value={newCode} placeholder="MATH 221" maxlength="24" autocomplete="off" aria-label={m.imp_manual_code()} />
					<input class="input" bind:value={newName} placeholder={m.imp_manual_name()} maxlength="80" autocomplete="off" aria-label={m.imp_manual_name()} />
					<button type="button" class="btn" disabled={!newCode.trim()} onclick={addNewProject}>{m.imp_manual_add()}</button>
				</div>
			{/if}

			{#if result?.errors.length}
				<div class="errs" role="alert">
					<p><b>{m.imp_items({ count: result.errors.length })}</b> {m.imp_errors()}</p>
					<ul>{#each result.errors as e, i (i)}<li>{issueMessage(e)}</li>{/each}</ul>
				</div>
			{/if}
			{#if result?.warnings.length}
				<div class="notes" role="status">
					<p><b>{m.imp_warnings()}</b></p>
					<ul>{#each result.warnings as w, i (i)}<li>{issueMessage(w)}</li>{/each}</ul>
				</div>
			{/if}

			{#each groups as g (g.code)}
				<div class="group">
					<p class="gh">
						<i style="background: {g.color ?? 'var(--line-strong)'}"></i><b>{g.code}</b><span class="gn">{g.name}</span>
						<span class="badge" class:new={!g.existing}>{g.existing ? m.imp_existing_project() : m.imp_new_project()}</span>
						<span class="bulk">
							<button type="button" class="btn btn-ghost small" aria-label={m.imp_all_label({ code: g.code })} onclick={() => g.rows.forEach((r) => (r.include = true))}>{m.imp_all()}</button>
							<button type="button" class="btn btn-ghost small" aria-label={m.imp_none_label({ code: g.code })} onclick={() => g.rows.forEach((r) => (r.include = false))}>{m.imp_none()}</button>
						</span>
					</p>
					<div class="thead" aria-hidden="true">
						<span></span><span>{m.imp_col_title()}</span><span>{m.imp_col_kind()}</span><span>{m.imp_col_due()}</span><span>{m.imp_col_time()}</span><span>{m.imp_col_hours()}</span><span>{m.imp_col_difficulty()}</span>
					</div>
					{#each g.rows as r (r.key)}
						<div class="r" class:off={!r.include}>
							<label class="inc"><input type="checkbox" bind:checked={r.include} aria-label={m.imp_include({ title: r.title })} /></label>
							{#if r.existingItemId}<p class="adds"><span class="br">{m.imp_adds_to()}</span><b>{r.title}</b><span class="muted">{kindLabel(r.kind)} · {r.date}</span></p>{:else}<input class="input t" bind:value={r.title} required={r.include} maxlength="120" aria-label={m.imp_col_title()} />
							<Select bind:value={r.kind} ariaLabel={m.imp_col_kind()} options={kindOptions} />
							<input class="input" type="date" bind:value={r.date} required={r.include} aria-label={m.item_due_date()} />
							<input class="input" type="time" bind:value={r.time} aria-label={m.imp_due_time()} />
							{#if r.subtasks.length}
								<span class="hrs"><input class="input" value={Math.round((rowMinutes(r) / 60) * 100) / 100} readonly title={m.imp_hours_sum()} aria-label={m.imp_hours_sum()} /></span>
							{:else}
								<span class="hrs"><input class="input" type="number" bind:value={r.hours} min="0.5" max="200" step="0.5" required={r.include} inputmode="decimal" aria-label={m.imp_hours_needed()} /></span>
							{/if}
							<Select bind:value={r.difficulty} ariaLabel={m.imp_col_difficulty()} options={levelOptions} />{/if}
							{#if r.duplicate || r.notes || r.branch}
								<p class="extra">
									{#if r.duplicate}<span class="dup">{m.imp_duplicate()}</span>{/if}
									{#if r.branch}<span class="br">{m.imp_branch({ name: r.branch })}</span>{/if}
									{#if r.notes}<span class="note">{r.notes}</span>{/if}
								</p>
							{/if}
							<div class="tools">
								{#if !r.existingItemId}
									<span class="projectpick"><Select bind:value={r.code} ariaLabel={m.imp_project_of()} options={projectSelect} onchange={(c) => moveTo(r, c)} /></span>
								{/if}
								<ReviewWaits after={r.after} options={targets(r)} titleOf={titleOfRef} onadd={(v) => addTo(r, v)} onremove={(a) => dropWait(r, a)} />
								<button type="button" class="btn btn-ghost small" onclick={() => addSub(r)}><Icon name="plus" size={14} />{m.imp_add_sub()}</button>
								<button type="button" class="btn btn-ghost small" aria-label={m.imp_row_remove({ title: r.title || m.imp_untitled() })} onclick={() => removeRow(r)}><Icon name="trash" size={14} /></button>
							</div>
							{#if r.subtasks.length}
								<ul class="subs" aria-label={m.imp_subtasks({ count: r.subtasks.length })}>
									{#each r.subtasks as sub, si (sub.key)}
										<li>
											<input class="input" bind:value={sub.title} required={r.include} maxlength="120" aria-label={m.imp_sub_title()} />
											<input class="input" type="date" bind:value={sub.date} required={r.include} aria-label={m.imp_sub_due()} />
											<span class="hrs"><input class="input" type="number" bind:value={sub.hours} min="0.25" max="200" step="0.25" required={r.include} inputmode="decimal" aria-label={m.imp_sub_hours()} /></span>
											<span class="mv">
												<button type="button" class="btn btn-ghost icon-btn" aria-label={m.imp_sub_up({ title: sub.title })} disabled={si === 0} onclick={() => moveSub(r, si, -1)}>↑</button>
												<button type="button" class="btn btn-ghost icon-btn" aria-label={m.imp_sub_down({ title: sub.title })} disabled={si === r.subtasks.length - 1} onclick={() => moveSub(r, si, 1)}>↓</button>
												<button type="button" class="btn btn-ghost icon-btn" aria-label={m.imp_sub_remove({ title: sub.title })} onclick={() => r.subtasks.splice(si, 1)}><Icon name="x" size={14} /></button>
											</span>
											<div class="subwait"><ReviewWaits after={sub.after} options={targets(sub, r)} titleOf={titleOfRef} onadd={(v) => addTo(sub, v)} onremove={(a) => dropWait(sub, a)} /></div>
										</li>
									{/each}
								</ul>
							{/if}
						</div>
					{/each}
					<button type="button" class="btn btn-ghost small additem" onclick={() => addItem(g.code)}><Icon name="plus" size={14} />{m.imp_add_item()}</button>
				</div>
			{/each}

			<footer>
				<button type="button" class="btn btn-ghost" onclick={() => ((text = ''), manual && (rows = []))}>{m.imp_clear()}</button>
				<button class="btn btn-primary" disabled={!chosen.length || saving}>
					{saving ? m.item_adding() : m.imp_add({ count: chosen.length })}
				</button>
			</footer>
		</form>
	{/if}
</div>

<style>
	.app-page {
		--page-w: 1120px;
	}
	.sub {
		margin: 2px 0 0;
		color: var(--muted);
		max-width: 64ch;
	}

	.scn {
		margin-bottom: 16px;
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
		gap: 10px;
	}
	.pick {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 11px 13px;
		border: 1px solid var(--line-strong);
		border-radius: 10px;
		background: var(--raised);
		cursor: pointer;
	}
	.pick input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.pick b {
		font-size: 13.5px;
	}
	.pick span {
		color: var(--muted);
		font-size: 12.5px;
	}
	.pick:hover {
		border-color: var(--muted);
	}
	.pick:has(input:checked) {
		border-color: var(--accent-text);
		box-shadow: inset 0 0 0 1px var(--accent-text);
	}
	.pick:has(input:focus-visible) {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	.addproject {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin-bottom: 8px;
	}
	.addproject .input {
		width: 170px;
		max-width: 100%;
		min-height: 34px;
	}
	.about {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1fr);
		gap: 10px;
		margin-top: 12px;
	}
	.f {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
		font-size: 12.5px;
		color: var(--muted);
	}
	@media (max-width: 640px) {
		.about {
			grid-template-columns: 1fr;
		}
	}
	.parts {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 18px;
		margin: 14px 0 0;
		padding: 0;
		border: 0;
	}
	.parts legend {
		float: left;
		margin-right: 14px;
		padding: 0;
		color: var(--muted);
		font-size: 12.5px;
		line-height: 26px;
	}
	.chk {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		font-size: 13px;
		cursor: pointer;
	}
	.steps {
		display: grid;
		gap: 16px;
	}
	.step {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.sh {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.sh h2 {
		margin: 0;
		font-size: 14px;
		font-weight: 600;
	}
	/* the sequence matters here, so the steps are numbered */
	.n {
		width: 22px;
		height: 22px;
		flex: none;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: var(--raised);
		box-shadow: inset 0 0 0 1px var(--line-strong);
		font-size: 12px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.help {
		margin: 8px 0 12px;
		color: var(--muted);
	}
	.prompt {
		flex: 1;
		margin: 0 0 12px;
		max-height: 230px;
		overflow: auto;
		padding: 12px 14px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--bg);
		color: var(--muted);
		font: inherit;
		font-size: 12.5px;
		line-height: 1.55;
		white-space: pre-wrap;
	}
	.copy {
		align-self: flex-start;
	}
	.reply {
		flex: 1;
		min-height: 230px;
		resize: vertical;
		font-size: 13px;
		line-height: 1.5;
	}
	.status {
		margin: 10px 0 0;
		min-height: 20px;
		font-size: 13px;
	}
	.status span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.muted {
		color: var(--muted);
	}
	.good {
		color: var(--ok);
	}
	.warn {
		color: var(--warn);
	}
	.bad {
		color: var(--danger);
	}

	.done {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px 14px;
		border-color: color-mix(in srgb, var(--ok) 40%, var(--line));
		animation: in 0.5s var(--ease-out-expo) both;
	}
	@keyframes in {
		from {
			opacity: 0;
			transform: translateY(-4px);
		}
	}
	.ok {
		width: 34px;
		height: 34px;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: var(--accent);
		color: var(--on-accent);
	}
	.dt {
		flex: 1 1 220px;
	}
	.dt h2 {
		margin: 0;
		font-size: 15px;
		font-weight: 600;
	}
	.dt p {
		margin: 2px 0 0;
		color: var(--muted);
	}

	.errs {
		margin: 0 0 14px;
		padding: 10px 14px;
		border: 1px solid color-mix(in srgb, var(--danger) 45%, transparent);
		border-radius: 10px;
		background: var(--danger-wash);
		font-size: 13px;
	}
	.errs p {
		margin: 0;
	}
	.errs ul {
		margin: 6px 0 0;
		padding-left: 18px;
		color: var(--muted);
	}

	.notes {
		margin: 0 0 14px;
		padding: 10px 14px;
		border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent);
		border-radius: 10px;
		font-size: 13px;
	}
	.notes p {
		margin: 0;
	}
	.notes ul {
		margin: 6px 0 0;
		padding-left: 18px;
		color: var(--muted);
	}

	.group + .group {
		margin-top: 18px;
	}
	.gh {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
		margin: 0 0 6px;
		font-size: 13.5px;
	}
	.gh i {
		width: 8px;
		height: 8px;
		border-radius: 2.5px;
	}
	.gh b {
		font-weight: 600;
	}
	.gn {
		color: var(--muted);
	}
	.badge {
		padding: 1px 8px;
		border-radius: 10px;
		background: var(--raised);
		box-shadow: inset 0 0 0 1px var(--line-strong);
		color: var(--muted);
		font-size: 11.5px;
		font-weight: 500;
	}
	.badge.new {
		background: var(--accent-wash);
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent-text) 40%, transparent);
		color: var(--accent-text);
	}

	/* phones: each item is a compact block; desktop: one table row */
	.thead {
		display: none;
	}
	.review .card-h {
		flex-wrap: wrap;
	}
	.r {
		display: grid;
		grid-template-columns: 26px repeat(2, minmax(0, 1fr));
		gap: 6px 8px;
		align-items: center;
		padding: 10px 0;
		border-top: 1px solid var(--line);
		transition: opacity 0.2s ease-out;
	}
	.r.off {
		opacity: 0.5;
	}
	.inc {
		grid-row: span 4;
		align-self: start;
		padding-top: 8px;
		display: grid;
		place-items: center;
	}
	.inc input {
		width: 16px;
		height: 16px;
		accent-color: var(--accent);
		cursor: pointer;
	}
	.t {
		grid-column: 2 / -1;
	}
	.r .input {
		min-height: 34px;
		padding: 6px 10px;
		font-size: 14px;
	}
	/* the dropdowns live in a child component, so reach them with :global */
	.r :global(button.input) {
		min-height: 34px;
		padding: 6px 28px 6px 10px;
		font-size: 14px;
	}
	/* the unit, since phones have no column headers */
	.hrs {
		position: relative;
		min-width: 0;
	}
	.hrs .input {
		width: 100%;
		padding-right: 24px;
		box-sizing: border-box;
		appearance: textfield;
	}
	.hrs::after {
		content: 'h';
		position: absolute;
		right: 10px;
		top: 50%;
		transform: translateY(-50%);
		color: var(--muted);
		font-size: 13px;
		pointer-events: none;
	}
	.adds {
		grid-column: 2 / -1;
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 2px 10px;
		font-size: 14px;
	}
	.note {
		margin: 10px 0 0;
		color: var(--muted);
		font-size: 12.5px;
	}
	.extra {
		grid-column: 2 / -1;
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
		font-size: 12.5px;
		color: var(--muted);
	}
	.dup {
		color: var(--warn);
		font-weight: 500;
	}
	.br {
		color: var(--accent-text);
	}
	/* a row's subtasks, indented under it */
	.subs {
		grid-column: 2 / -1;
		list-style: none;
		margin: 0;
		padding: 0 0 0 12px;
		border-left: 2px solid var(--line);
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.subs li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 140px 84px auto;
		gap: 8px;
		align-items: center;
	}
	.subwait {
		grid-column: 1 / -1;
		margin: 0;
	}
	.mv {
		display: inline-flex;
	}
	.bulk {
		margin-left: auto;
		display: inline-flex;
		gap: 2px;
	}
	.small {
		height: 28px;
		padding: 0 9px;
		font-size: 12.5px;
	}
	.tools {
		grid-column: 2 / -1;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 10px;
	}
	.projectpick {
		width: 200px;
		max-width: 100%;
	}
	.projectpick :global(button.input) {
		min-height: 28px;
		padding: 2px 26px 2px 10px;
		font-size: 12.5px;
	}
	.additem {
		margin-top: 4px;
	}
	@media (max-width: 600px) {
		.subs li {
			grid-template-columns: minmax(0, 1fr) 84px auto;
		}
		.subs li > :first-child {
			grid-column: 1 / -1;
		}
	}

	footer {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 14px;
		padding-top: 14px;
		border-top: 1px solid var(--line);
	}

	@media (min-width: 900px) {
		.steps {
			grid-template-columns: 1fr 1fr;
		}
		.thead,
		.r {
			display: grid;
			grid-template-columns: 26px minmax(0, 1fr) 128px 150px 116px 84px 126px;
			gap: 8px;
		}
		.thead {
			padding: 0 0 6px;
			font-size: 12px;
			color: var(--muted);
		}
		.r {
			padding: 6px 0;
		}
		.inc {
			grid-row: auto;
			padding-top: 0;
		}
		.t {
			grid-column: auto;
		}
		.extra {
			grid-column: 2 / -1;
			margin-top: -2px;
		}
	}
</style>
