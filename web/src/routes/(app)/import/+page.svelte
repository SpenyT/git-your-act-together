<script lang="ts">
	import { untrack } from 'svelte';
	import { data } from '#lib/state/data.svelte.js';
	import { validateImport, type Kind } from '#lib/engine/index.js';
	import { importPrompt, newCourses, toReviewRows, type ReviewRow } from '#lib/import.js';
	import { courseColor } from '#lib/color.js';
	import { fmtMinutes } from '#lib/date.js';
	import Icon from '#lib/components/Icon.svelte';

	const KINDS: Kind[] = ['exam', 'assignment', 'reading', 'project', 'other'];
	const LEVELS = ['1 · Light', '2 · Easy', '3 · Medium', '4 · Hard', '5 · Hardest'];
	const norm = (s: string) => s.trim().toLowerCase();

	// 1. The prompt
	const prompt = $derived(importPrompt(data.today));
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
	const result = $derived(text.trim() ? validateImport(text) : null);
	const found = $derived(result?.courses.reduce((s, c) => s + c.items.length, 0) ?? 0);

	// 3. Editable review rows, rebuilt whenever the pasted reply changes
	let rows = $state<ReviewRow[]>([]);
	$effect(() => {
		const r = result;
		rows = r ? untrack(() => toReviewRows(r, data.courses, data.items)) : [];
	});
	const chosen = $derived(rows.filter((r) => r.include));
	const totalMin = $derived(chosen.reduce((s, r) => s + r.hours * 60, 0));
	const groups = $derived.by(() => {
		const m = new Map<string, { code: string; name: string; existing: boolean; color: string | null; rows: ReviewRow[] }>();
		for (const r of rows) {
			const g = m.get(norm(r.code));
			if (g) g.rows.push(r);
			else {
				const course = r.existingCourseId ? data.courseById.get(r.existingCourseId) : undefined;
				m.set(norm(r.code), {
					code: r.code,
					name: r.courseName,
					existing: !!r.existingCourseId,
					color: course ? courseColor(course.color) : null,
					rows: [r]
				});
			}
		}
		return [...m.values()];
	});

	let saving = $state(false);
	let done = $state<{ items: number; courses: number } | null>(null);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		saving = true;
		try {
			const ids = new Map(data.courses.map((c) => [norm(c.code), c.id]));
			const create = newCourses(rows).map((c) => ({ ...c, id: crypto.randomUUID() }));
			for (const c of create) ids.set(norm(c.code), c.id);
			// Items reference their course, so new courses are saved first.
			if (create.length) {
				await data.addCourses(create);
				if (data.error) return;
			}
			const picked = chosen;
			await data.addItems(
				picked.map((r) => ({
					course_id: ids.get(norm(r.code))!,
					kind: r.kind,
					title: r.title.trim(),
					due_at: new Date(`${r.date}T${r.time || '23:59'}`).toISOString(),
					est_minutes: Math.max(1, Math.round(r.hours * 60)),
					difficulty: r.difficulty,
					notes: r.notes
				}))
			);
			if (data.error) return;
			done = { items: picked.length, courses: new Set(picked.map((r) => norm(r.code))).size };
			text = '';
		} finally {
			saving = false;
		}
	}
</script>

<svelte:head><title>Import · Git your act together</title></svelte:head>

<div class="page">
	<header class="ph">
		<h1>Import a syllabus</h1>
		<p class="sub">Turn a course outline into planned study time in about a minute. Works with ChatGPT, Claude, Gemini or any other AI chat.</p>
	</header>

	{#if done}
		<section class="card done" role="status">
			<span class="ok"><Icon name="check" size={18} /></span>
			<div class="dt">
				<h2>Added {done.items} {done.items === 1 ? 'item' : 'items'} from {done.courses} {done.courses === 1 ? 'course' : 'courses'}</h2>
				<p>They're already in your plan.</p>
			</div>
			<a class="btn btn-primary" href="/">See today</a>
			<a class="btn" href="/timeline">Open timeline</a>
		</section>
	{/if}

	<div class="steps">
		<section class="card step" aria-labelledby="s1">
			<div class="sh"><span class="n">1</span><h2 id="s1">Copy the prompt</h2></div>
			<p class="help">It tells the AI exactly what to pull out of your syllabus and how to format it.</p>
			<pre class="prompt" tabindex="-1" bind:this={promptEl}>{prompt}</pre>
			<button class="btn btn-primary copy" onclick={copy}>
				<Icon name={copied ? 'check' : 'copy'} size={16} />{copied ? 'Copied' : 'Copy prompt'}
			</button>
		</section>

		<section class="card step" aria-labelledby="s2">
			<div class="sh"><span class="n">2</span><h2 id="s2">Paste the reply</h2></div>
			<p class="help">Paste the prompt into the AI, add your syllabus (text or PDF), then paste its whole reply here.</p>
			<textarea
				class="input reply"
				bind:value={text}
				placeholder="Paste the AI's reply here…"
				spellcheck="false"
				aria-describedby="reply-status"
			></textarea>
			<p id="reply-status" class="status" aria-live="polite">
				{#if !result}
					<span class="muted">Waiting for the reply.</span>
				{:else if found && !result.errors.length}
					<span class="good"><Icon name="check" size={14} />Found {found} {found === 1 ? 'item' : 'items'} in {result.courses.length} {result.courses.length === 1 ? 'course' : 'courses'}.</span>
				{:else if found}
					<span class="warn">Found {found} {found === 1 ? 'item' : 'items'}; {result.errors.length} couldn't be read.</span>
				{:else}
					<span class="bad">{result.errors[0]}</span>
				{/if}
			</p>
		</section>
	</div>

	{#if rows.length}
		<form class="card review" onsubmit={submit} aria-labelledby="s3">
			<div class="card-h">
				<div class="sh"><span class="n">3</span><h2 id="s3">Review and add</h2></div>
				<span class="meta">{chosen.length} of {rows.length} selected · {fmtMinutes(totalMin)} of work</span>
			</div>

			{#if result?.errors.length}
				<div class="errs" role="alert">
					<p><b>{result.errors.length} {result.errors.length === 1 ? 'item' : 'items'} couldn't be read</b> and will be skipped. Fix them in the AI's reply, or add them by hand.</p>
					<ul>{#each result.errors as e (e)}<li>{e}</li>{/each}</ul>
				</div>
			{/if}

			{#each groups as g (g.code)}
				<div class="group">
					<p class="gh">
						<i style="background: {g.color ?? 'var(--line-strong)'}"></i><b>{g.code}</b><span class="gn">{g.name}</span>
						<span class="badge" class:new={!g.existing}>{g.existing ? 'Existing course' : 'New course'}</span>
					</p>
					<div class="thead" aria-hidden="true">
						<span></span><span>Title</span><span>Kind</span><span>Due</span><span>Time</span><span>Hours</span><span>Difficulty</span>
					</div>
					{#each g.rows as r (r.key)}
						<div class="r" class:off={!r.include}>
							<label class="inc"><input type="checkbox" bind:checked={r.include} aria-label="Include {r.title}" /></label>
							<input class="input t" bind:value={r.title} required={r.include} maxlength="120" aria-label="Title" />
							<select class="input" bind:value={r.kind} aria-label="Kind">
								{#each KINDS as k (k)}<option value={k}>{k[0].toUpperCase() + k.slice(1)}</option>{/each}
							</select>
							<input class="input" type="date" bind:value={r.date} required={r.include} aria-label="Due date" />
							<input class="input" type="time" bind:value={r.time} aria-label="Due time" />
							<span class="hrs"><input class="input" type="number" bind:value={r.hours} min="0.5" max="200" step="0.5" required={r.include} inputmode="decimal" aria-label="Hours needed" /></span>
							<select class="input" bind:value={r.difficulty} aria-label="Difficulty">
								{#each LEVELS as l, i (l)}<option value={i + 1}>{l}</option>{/each}
							</select>
							{#if r.duplicate || r.notes}
								<p class="extra">
									{#if r.duplicate}<span class="dup">Already in your plan</span>{/if}
									{#if r.notes}<span class="note">{r.notes}</span>{/if}
								</p>
							{/if}
						</div>
					{/each}
				</div>
			{/each}

			<footer>
				<button type="button" class="btn btn-ghost" onclick={() => (text = '')}>Clear</button>
				<button class="btn btn-primary" disabled={!chosen.length || saving}>
					{saving ? 'Adding…' : `Add ${chosen.length} ${chosen.length === 1 ? 'item' : 'items'} to plan`}
				</button>
			</footer>
		</form>
	{/if}
</div>

<style>
	.page {
		max-width: 1120px;
		margin: 0 auto;
		padding: 20px 16px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	h1 {
		margin: 0;
		font-size: 24px;
		font-weight: 600;
		letter-spacing: -0.025em;
	}
	.sub {
		margin: 2px 0 0;
		color: var(--muted);
		max-width: 64ch;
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
	.r select.input {
		padding-right: 28px;
		background-position:
			calc(100% - 15px) 52%,
			calc(100% - 10px) 52%;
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

	footer {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 14px;
		padding-top: 14px;
		border-top: 1px solid var(--line);
	}

	@media (min-width: 900px) {
		.page {
			padding: 28px 32px;
			gap: 20px;
		}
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
