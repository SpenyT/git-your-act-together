<script lang="ts">
	// The commit line: type a deadline like a git command, see what's wrong with it as you type, and
	// watch the change log beside it. The reading and the checks run in the Rust engine (lib/commit.ts
	// builds what it needs); this file is the terminal around it.
	import { getLocale } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { notify, setHead, ui } from '#lib/state/ui.svelte.js';
	import { buildPlanInput } from '#lib/state/plan-input.js';
	import { commitContext, plan as computePlan, type CommitDiag, type CommitParse, type Kind } from '#lib/engine/index.js';
	import { buildContext, lintMessage, segments } from '#lib/commit.js';
	import { fmtMinutes, relativeDay } from '#lib/date.js';
	import { kindLabel } from '#lib/labels.js';
	import type { Row } from '#lib/supabase.js';
	import CourseTag from './CourseTag.svelte';
	import Icon from './Icon.svelte';

	let text = $state('');
	let input = $state<HTMLInputElement>();
	let scroll = $state(0);
	let shake = $state(false);
	let expanded = $state(false);

	// A reader built from the student's data; rebuilt (and the old one freed) whenever it changes.
	let reader = $state.raw<ReturnType<typeof commitContext>>();
	$effect(() => {
		const r = commitContext(buildContext(data, ui.head));
		reader = r;
		return () => r.free();
	});
	const p = $derived.by((): CommitParse | null => {
		try {
			return reader ? reader.parse(text) : null;
		} catch {
			return null; // read against a reader that was just replaced
		}
	});

	// Would it fit? Plan the student's week with this item added and see if it comes back overloaded.
	const fit = $derived.by(() => {
		if (!p || p.action !== 'commit' || !p.title || !p.course_id || p.diagnostics.some((d) => d.level === 'error')) return null;
		const draft: Row<'items'> = {
			id: '__draft',
			user_id: '',
			course_id: p.course_id,
			kind: p.kind as Kind,
			title: p.title,
			due_at: new Date(`${p.due}T23:59`).toISOString(),
			est_minutes: p.minutes,
			difficulty: p.difficulty,
			notes: null,
			done_at: null,
			parent_id: p.parent_id,
			branch_id: p.branch_id,
			unblocked: false,
			created_at: ''
		};
		const waits: Row<'item_deps'>[] = p.after.map((a) => ({ user_id: '', item_id: '__draft', depends_on: a, created_at: '' }));
		// (not `{ ...data }`: a class's reactive fields aren't own properties, so they wouldn't be copied)
		const input = buildPlanInput(
			{
				items: [...data.items, draft],
				logs: data.logs,
				availability: data.availability,
				overrides: data.overrides,
				pins: data.pins,
				deps: [...data.deps, ...waits],
				skips: data.skips,
				busyByDate: data.busyByDate
			},
			data.today
		);
		return computePlan(input).overloaded.find((o) => o.item_id === '__draft') ?? null;
	});

	const rank = { error: 0, warning: 1, hint: 2 } as const;
	const diags = $derived.by((): CommitDiag[] => {
		const list = [...(p?.diagnostics ?? [])];
		if (fit) list.push({ level: 'warning', code: fit.reason === 'waiting' ? 'wont_fit_waiting' : 'wont_fit', start: 0, end: text.length, args: { time: fmtMinutes(fit.minutes) } });
		return list.sort((a, b) => rank[a.level] - rank[b.level]);
	});
	const errors = $derived(diags.filter((d) => d.level === 'error').length);
	const runs = $derived(segments(text, p?.diagnostics ?? []));

	const headLabel = $derived.by(() => {
		const course = data.courseById.get(ui.head.course ?? '');
		if (!course) return '';
		const branch = data.branches.find((b) => b.id === ui.head.branch);
		return branch ? `${course.code}/${branch.name}` : course.code;
	});

	const title = (id: string) => data.itemById.get(id)?.title ?? '';
	const course = $derived(p?.course_id ? data.courseById.get(p.course_id) : undefined);
	const typed = (field: string) => p?.explicit.includes(field);

	function more() {
		if (p) ui.prefill = { title: p.title, minutes: typed('minutes') ? p.minutes : undefined, due: typed('due') ? p.due : undefined, courseId: p.course_id ?? undefined, kind: typed('kind') ? (p.kind as Kind) : undefined };
		ui.adding = true;
		text = '';
	}

	const sha = (id: string) => data.commits.find((c) => c.item_id === id)?.hash.slice(0, 7) ?? '';

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!p || p.action === 'empty') return;
		if (errors) {
			shake = true;
			setTimeout(() => (shake = false), 400);
			return;
		}
		if (p.action === 'commit') {
			if (!p.title) return;
			if (!p.course_id) return more(); // no course yet: the full form can make one
			const id = crypto.randomUUID();
			const branch = p.new_branch ? data.addBranch(p.course_id, p.new_branch) : p.branch_id;
			void data.addItems([
				{
					id,
					course_id: p.course_id,
					kind: p.kind as Kind,
					title: p.title,
					due_at: new Date(`${p.due}T23:59`).toISOString(),
					est_minutes: p.minutes,
					difficulty: p.difficulty,
					parent_id: p.parent_id,
					branch_id: branch
				}
			]);
			for (const a of p.after) void data.addDep(id, a);
			notify(m.commit_toast({ sha: sha(id), title: p.title }), () => data.deleteItem(id));
		} else if (p.action === 'checkout' && p.course_id) {
			const branch = p.new_branch ? data.addBranch(p.course_id, p.new_branch) : (p.branch_id ?? null);
			setHead(p.course_id, branch);
			const code = data.courseById.get(p.course_id)?.code ?? '';
			const name = p.new_branch ?? data.branches.find((b) => b.id === branch)?.name;
			notify(m.commit_toast_checkout({ name: name ? `${code}/${name}` : code }));
		} else if (p.action === 'branch' && p.course_id && p.new_branch) {
			data.addBranch(p.course_id, p.new_branch);
			notify(m.commit_toast_branch({ name: p.new_branch }));
		} else if (p.action === 'merge' && p.item_id && p.after[0]) {
			void data.addDep(p.item_id, p.after[0]);
			notify(m.commit_toast_merge({ sha: sha(p.item_id), from: title(p.after[0]), to: title(p.item_id) }));
		}
		text = '';
		scroll = 0;
	}

	const follow = () => (scroll = input?.scrollLeft ?? 0);

	// "5m", "2h", "3d" ago, in the app's language
	function ago(iso: string): string {
		const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
		const rtf = new Intl.RelativeTimeFormat(getLocale(), { numeric: 'auto', style: 'narrow' });
		if (s < 45) return rtf.format(0, 'second');
		if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
		if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
		return rtf.format(-Math.round(s / 86400), 'day');
	}
	const shown = $derived(data.commits.slice(0, expanded ? 12 : 4));
</script>

<div class="commit">
	<form class="term" onsubmit={submit}>
		<div class="row">
			<label class="field" class:shake class:bad={errors > 0}>
				<span class="sr">{m.commit_label()}</span>
				{#if headLabel}<span class="head">({headLabel})</span>{/if}<span class="prompt" aria-hidden="true">$</span>
				<span class="editor">
					<span class="mirror" aria-hidden="true" style:transform="translateX({-scroll}px)">{#each runs as r, i (i)}<span class={r.level}>{r.text}</span>{/each}</span>
					<input
						bind:this={input}
						bind:value={text}
						placeholder={m.commit_placeholder()}
						autocomplete="off"
						autocapitalize="sentences"
						spellcheck="false"
						enterkeyhint="done"
						maxlength="300"
						aria-invalid={errors > 0}
						aria-describedby="lint"
						onscroll={follow}
						oninput={follow}
						onkeyup={follow}
						onclick={follow}
					/>
				</span>
			</label>
			<button type="button" class="btn btn-ghost icon-btn" aria-label={m.commit_more()} title={m.commit_more()} onclick={more}><Icon name="plus" size={16} /></button>
			<button class="btn btn-primary" disabled={!p || p.action === 'empty'}>{errors ? m.commit_errors({ count: errors }) : m.commit_button()}</button>
		</div>

		<ul id="lint" class="lint" aria-live="polite">
			{#each diags.slice(0, 4) as d, i (i)}
				<li class={d.level}><span class="lv">{d.level}</span>{lintMessage(d)}</li>
			{/each}
		</ul>

		{#if p?.action === 'commit' && p.title}
			<p class="staged">
				<span class="t">+ {p.title}</span>
				{#if course}<span class:dflt={!typed('course')}><CourseTag {course} /></span>{/if}
				<span class:dflt={!typed('minutes')}>{fmtMinutes(p.minutes)}</span>
				<span class:dflt={!typed('due')}>{relativeDay(p.due, data.today)}</span>
				<span class:dflt={!typed('kind')}>{kindLabel(p.kind)}</span>
				{#if p.parent_id}<span>{m.commit_staged_in({ title: title(p.parent_id) })}</span>{/if}
				{#each p.after as a (a)}<span>{m.commit_staged_after({ title: title(a) })}</span>{/each}
				{#if p.new_branch ?? p.branch_id}<span class="br">#{p.new_branch ?? data.branches.find((b) => b.id === p.branch_id)?.name}</span>{/if}
			</p>
		{/if}

		<details class="formats">
			<summary>{m.commit_formats()}</summary>
			<div class="fmt">
				<p class="k">{m.commit_easy()}</p>
				<p>{m.commit_fmt_easy()}</p>
				<code>{m.commit_ex_easy()}</code>
				<p class="k">{m.commit_git()}</p>
				<p>{m.commit_fmt_git()}</p>
				<code>{m.commit_ex_git()}</code>
				<p>{m.commit_fmt_more()}</p>
			</div>
		</details>
	</form>

	<aside class="log" class:compact={!expanded} aria-label={m.commit_log()}>
		<div class="lh">{m.commit_log()}</div>
		{#each shown as c (c.id)}
			<button class="c" class:new={c === data.commits[0]} disabled={!c.item_id || !data.itemById.has(c.item_id)} onclick={() => c.item_id && (ui.editing = c.item_id)}>
				<span class="sha">{c.hash.slice(0, 7)}</span><span class="msg">{c.message}</span><span class="dd">{ago(c.at)}</span>
			</button>
		{:else}
			<p class="empty">{m.commit_log_empty()}</p>
		{/each}
		{#if data.commits.length > 2}
			<button class="more" class:few={data.commits.length <= 4} onclick={() => (expanded = !expanded)}>{expanded ? m.commit_log_less() : m.commit_log_more()}</button>
		{/if}
	</aside>
</div>

<style>
	.commit {
		display: grid;
		gap: 12px;
		font-family: ui-monospace, monospace;
		font-variant-numeric: tabular-nums;
	}
	.term,
	.log {
		border: 1px solid var(--line);
		border-radius: 12px;
		background: var(--surface);
		min-width: 0;
	}
	.term {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px;
	}
	.row {
		display: flex;
		gap: 6px;
		align-items: center;
	}
	.field {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 8px;
		height: 40px;
		padding: 0 12px;
		border: 1px solid var(--line-strong);
		border-radius: 8px;
		background: var(--raised);
	}
	.field:focus-within {
		border-color: var(--accent-text);
	}
	.field.bad:focus-within {
		border-color: var(--danger);
	}
	.head {
		color: var(--muted);
		white-space: nowrap;
		font-size: 13px;
	}
	.prompt {
		margin-left: -2px;
		color: var(--accent-text);
		font-weight: 600;
	}
	/* the input is see-through; the mirror behind it paints the same text with underlines */
	.editor {
		position: relative;
		flex: 1;
		min-width: 0;
		height: 100%;
		overflow: hidden;
	}
	.mirror,
	input {
		font: inherit;
		font-size: 14px;
		letter-spacing: 0;
		line-height: 38px;
		white-space: pre;
	}
	.mirror {
		position: absolute;
		inset: 0 auto 0 0;
		color: var(--text);
		pointer-events: none;
	}
	.mirror .error,
	.mirror .warning {
		text-decoration-line: underline;
		text-decoration-style: wavy;
		text-decoration-thickness: 1.5px;
		text-underline-offset: 4px;
	}
	.mirror .error {
		text-decoration-color: var(--danger);
	}
	.mirror .warning {
		text-decoration-color: var(--warn);
	}
	input {
		position: relative;
		width: 100%;
		height: 100%;
		padding: 0;
		border: 0;
		background: none;
		color: transparent;
		caret-color: var(--text);
	}
	input:focus {
		outline: none;
	}
	input::placeholder {
		color: var(--faint);
	}
	.shake {
		animation: shake 0.4s;
	}
	@keyframes shake {
		25% {
			transform: translateX(-4px);
		}
		75% {
			transform: translateX(4px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.shake {
			animation: none;
		}
	}
	.btn-primary {
		height: 40px;
		white-space: nowrap;
	}

	.lint {
		list-style: none;
		margin: 0;
		padding: 0 4px;
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: 12.5px;
	}
	.lint:empty {
		display: none;
	}
	.lint li {
		display: flex;
		gap: 8px;
	}
	.lv {
		flex: none;
		width: 7ch;
		font-weight: 600;
	}
	.error .lv {
		color: var(--danger);
	}
	.warning .lv {
		color: var(--warn);
	}
	.hint .lv {
		color: var(--faint);
	}
	.hint {
		color: var(--muted);
	}
	.staged {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
		margin: 0;
		padding: 0 4px;
		font-size: 12.5px;
		color: var(--text);
	}
	.t {
		color: var(--ok);
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dflt {
		color: var(--faint);
	}
	.br {
		color: var(--accent-text);
	}

	.formats {
		padding: 0 4px;
		font-size: 12.5px;
		color: var(--muted);
	}
	.formats summary {
		cursor: pointer;
		width: fit-content;
	}
	.formats summary:hover {
		color: var(--text);
	}
	.fmt {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding-top: 8px;
		font-family: inherit;
		line-height: 1.5;
	}
	.fmt p {
		margin: 0;
	}
	.fmt .k {
		margin-top: 4px;
		color: var(--text);
		font-weight: 600;
	}
	.fmt code {
		display: block;
		padding: 8px 10px;
		border-radius: 8px;
		background: var(--bg);
		color: var(--text);
		overflow-x: auto;
		white-space: pre;
		font-family: inherit;
	}

	.log {
		display: flex;
		flex-direction: column;
		font-size: 12.5px;
		overflow: hidden;
	}
	.lh {
		padding: 10px 14px;
		border-bottom: 1px solid var(--line);
		color: var(--faint);
	}
	.c {
		display: flex;
		gap: 10px;
		width: 100%;
		padding: 9px 14px;
		border: 0;
		border-bottom: 1px solid var(--line);
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		white-space: nowrap;
		cursor: pointer;
	}
	.c:disabled {
		cursor: default;
	}
	.c:not(:disabled):hover {
		background: var(--hover);
	}
	.c:focus-visible,
	.more:focus-visible {
		outline: 2px solid var(--accent-text);
		outline-offset: -2px;
	}
	.msg {
		min-width: 0;
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.sha,
	.dd {
		color: var(--accent-text);
	}
	.dd {
		flex: none;
		color: var(--faint);
	}
	.new .sha {
		color: var(--ok);
	}
	.more {
		padding: 8px 14px;
		border: 0;
		background: none;
		color: var(--muted);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.more:hover {
		color: var(--text);
	}
	.empty {
		margin: 0;
		padding: 12px 14px;
		color: var(--faint);
		white-space: normal;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	/* phones: Today comes first, so the log shows only its two newest commits until opened */
	@media (max-width: 899px) {
		.log.compact .c:nth-child(n + 4) {
			display: none;
		}
	}
	@media (min-width: 900px) {
		.more.few {
			display: none;
		}
		.commit {
			grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
			align-items: start;
		}
	}
</style>
