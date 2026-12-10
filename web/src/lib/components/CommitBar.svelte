<script module lang="ts">
	// The lines committed in this tab (newest last), for ↑ in the bar. Memory only: with encryption on,
	// writing titles to this device's storage would leave them readable.
	const history: string[] = [];
</script>

<script lang="ts">
	// The commit line: type a deadline like a git command, see what's wrong with it as you type, and
	// watch the change log beside it. The reading and the checks run in the Rust engine (lib/commit.ts
	// builds what it needs); this file is the terminal around it.
	import { tick } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { act, notify, setHead, ui } from '#lib/state/ui.svelte.js';
	import { buildPlanInput, buildSnapshot } from '#lib/state/plan-input.js';
	import { commitContext, workspace, type CommitCompletion, type CommitDiag, type CommitParse, type CommitSuggestion, type Kind } from '#lib/engine/index.js';
	import { buildContext, lintMessage, segments } from '#lib/commit.js';
	import { depRow } from '#lib/deps.js';
	import { dayMonth, fmtMinutes, relativeDay, shortWeekday } from '#lib/date.js';
	import { kindLabel } from '#lib/labels.js';
	import type { Item } from '#lib/supabase.js';
	import ProjectTag from './ProjectTag.svelte';
	import Icon from './Icon.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';

	let text = $state('');
	let input = $state<HTMLInputElement>();
	// The format guide floats over the tiles under the card, so opening it never moves the grid. It folds
	// away on a click outside the card (typing in the bar keeps it open), on Esc, and while Today is being arranged.
	let formats = $state<HTMLDetailsElement>();
	let card = $state<HTMLDivElement>();
	$effect(() => {
		if (ui.layoutEdit && formats) formats.open = false;
	});
	function closeFormats(e: Event) {
		if (!formats?.open) return;
		if (e instanceof KeyboardEvent) {
			if (e.key !== 'Escape') return;
			e.preventDefault();
			e.stopPropagation(); // Esc closes the guide only, not the layout editor behind it
			formats.querySelector('summary')?.focus();
		} else if (card?.contains(e.target as Node)) return;
		formats.open = false;
	}
	let scroll = $state(0);
	let shake = $state(false);
	let focused = $state(false);
	let cursor = $state(0);
	// the menu of suggestions: Esc hides it until the next keystroke; Enter accepts only after ↑/↓
	let dismissed = $state(false);
	let active = $state(0);
	let arrowed = $state(false);
	let up = $state(false);
	let field = $state<HTMLElement>();

	// "C" or "/" anywhere lands here: take the keyboard as soon as the bar is on screen.
	$effect(() => {
		if (ui.focusCommit && input) {
			ui.focusCommit = false;
			input.focus();
		}
	});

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

	const comp = $derived.by((): CommitCompletion | null => {
		try {
			return reader && focused ? reader.complete(text, cursor) : null;
		} catch {
			return null;
		}
	});
	const shown = $derived(!dismissed && comp ? comp.items : []);
	const menu = $derived(shown.length > 0);
	$effect(() => {
		if (!menu) return;
		// opens upward when the space below is short (a phone's keyboard)
		const r = field?.getBoundingClientRect();
		const room = (window.visualViewport?.height ?? innerHeight) - (r?.bottom ?? 0);
		up = !!r && room < 280 && r.top > room;
		document.getElementById(`sg-${active}`)?.scrollIntoView({ block: 'nearest' });
	});

	/** The faint words next to a suggestion. */
	function detail(s: CommitSuggestion): string {
		const key = (k: string) => (m as unknown as Record<string, (() => string) | undefined>)[k]?.() ?? '';
		const item = s.id ? data.itemById.get(s.id) : undefined;
		switch (s.kind) {
			case 'command':
				return key(`commit_cmd_${s.value}`);
			case 'option':
				return key(`commit_opt_${s.value}`);
			case 'difficulty':
				return key(`commit_diff_${s.value}`);
			case 'item':
				return item ? `${data.projectById.get(item.project_id)?.code ?? ''} · ${relativeDay(item.due_at.slice(0, 10), data.today)}` : '';
			case 'project':
				return data.projectById.get(s.id ?? '')?.name ?? '';
			case 'kind':
				return s.value ? kindLabel(s.value) : '';
			case 'date':
				return s.value ? `${shortWeekday(s.value)} ${dayMonth(s.value)}` : '';
			default:
				return '';
		}
	}
	/** What a row calls itself: an option shows what it writes (in, -p, @ …). */
	const name = (s: CommitSuggestion) => (s.kind === 'option' && !s.label.startsWith('-') ? s.insert.replace(/\s*"$/, '').trim() : s.label);

	async function accept(i: number) {
		const s = comp?.items[i];
		if (!s || !comp) return;
		const at = comp.start + s.insert.length;
		text = text.slice(0, comp.start) + s.insert + text.slice(comp.end);
		cursor = at;
		active = 0;
		arrowed = false;
		dismissed = false;
		await tick();
		input?.focus();
		input?.setSelectionRange(at, at);
		follow();
	}

	function onkeydown(e: KeyboardEvent) {
		if (!menu) {
			const browsing = at >= 0;
			if (e.key === 'ArrowUp' && history.length && (browsing || !text || cursor === 0)) {
				e.preventDefault();
				recall(browsing ? Math.max(0, at - 1) : history.length - 1);
			} else if (e.key === 'ArrowDown' && browsing) {
				e.preventDefault();
				recall(at + 1 < history.length ? at + 1 : -1);
			} else if (e.key === 'Escape') {
				// first Esc closes the menu or leaves the history, the next one lets go of the bar
				if (browsing) recall(-1);
				else input?.blur();
			}
			return;
		}
		if (e.key === 'ArrowRight' && ghost) {
			e.preventDefault();
			void accept(active);
			return;
		}
		const n = shown.length;
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			active = (active + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
			arrowed = true;
		} else if ((e.key === 'Tab' && !e.shiftKey) || (e.key === 'Enter' && arrowed)) {
			e.preventDefault();
			void accept(active);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			dismissed = true;
		}
	}
	// the rest of the chosen suggestion, drawn faintly after what is typed (Tab or → takes it)
	const ghost = $derived.by(() => {
		const s = menu && comp ? comp.items[active] : undefined;
		const typedWord = comp ? text.slice(comp.start, comp.end) : '';
		if (!s || !typedWord || cursor !== text.length || !s.insert.toLowerCase().startsWith(typedWord.toLowerCase())) return '';
		return s.insert.slice(typedWord.length);
	});

	// ↑ / ↓ in the bar walk back through what was committed; the line being written is kept to come back to
	let at = -1;
	let draft = '';
	function recall(to: number) {
		if (at < 0) draft = text;
		at = to;
		text = at < 0 ? draft : history[at];
		cursor = text.length;
		dismissed = true;
		void tick().then(() => {
			input?.setSelectionRange(cursor, cursor);
			follow();
		});
	}

	const edited = () => {
		at = -1;
		cursor = input?.selectionStart ?? text.length;
		active = 0;
		arrowed = false;
		dismissed = false;
	};
	const moved = () => (cursor = input?.selectionStart ?? text.length);

	// Would it fit? Plan the student's week with this item added and see if it comes back overloaded.
	// The key holds only what the plan reads of the line, so typing the title (most keys) plans nothing again.
	const fitKey = $derived(
		!p || p.action !== 'commit' || !p.title || !(p.project_id || p.new_project) || p.diagnostics.some((d) => d.level === 'error')
			? ''
			: JSON.stringify([p.project_id, p.due, p.minutes, p.difficulty, p.parent_id, p.kind === 'exam', p.after])
	);
	const fit = $derived.by(() => {
		if (!fitKey) return null;
		const [project_id, due, minutes, difficulty, parent_id, isExam, after]: [string | null, string, number, number, string | null, boolean, string[]] = JSON.parse(fitKey);
		const draft: Item = {
			id: '__draft',
			user_id: '',
			workspace_id: '',
			project_id: project_id ?? '__project',
			title: '', // the plan never reads it
			due_at: new Date(`${due}T23:59`).toISOString(),
			est_minutes: minutes,
			difficulty,
			notes: null,
			done_at: null,
			parent_id,
			unblocked: false,
			archived: false,
			status: 'todo',
			priority: 3,
			created_at: ''
		};
		const exam = isExam && data.builtin('exam');
		const tagged = exam ? [...data.itemLabels, { item_id: '__draft', label_id: exam.id, workspace_id: '', cascade: true }] : data.itemLabels;
		const waits = after.map((a) => depRow('__draft', a, (id) => data.projectById.has(id), { user_id: '', workspace_id: '' }));
		// a workspace of its own, with the draft in it (freed right away)
		const ws = workspace(buildSnapshot({ projects: data.projects, items: [...data.tickets, draft], logs: data.logs, deps: [...data.deps, ...waits], labels: data.labels, itemLabels: tagged, projectLabels: data.projectLabels }));
		try {
			return ws.plan({ ...buildPlanInput(data, data.today), prev: [] }).overloaded.find((o) => o.item_id === '__draft') ?? null;
		} finally {
			ws.free();
		}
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
		return data.pathOf(ui.head.project);
	});

	const title = (id: string) => data.nameOf(id); // an item's title or a project's path
	const project = $derived(p?.project_id ? data.projectById.get(p.project_id) : undefined);
	const typed = (field: string) => p?.explicit.includes(field);

	/** A chip was clicked: select what it says in the line, or, if the line doesn't say it, offer that option. */
	async function change(field: string) {
		const span = p?.spans[field];
		input?.focus();
		if (span) {
			cursor = span[1];
			input?.setSelectionRange(span[0], span[1]);
			return;
		}
		text = `${text}${text && !text.endsWith(' ') ? ' ' : ''}/${field}`;
		cursor = text.length;
		active = 0;
		arrowed = true; // Enter or Tab takes the one option that is left
		dismissed = false;
		await tick();
		input?.setSelectionRange(cursor, cursor);
		follow();
	}

	function more() {
		if (p) ui.prefill = { title: p.title, minutes: typed('minutes') ? p.minutes : undefined, due: typed('due') ? p.due : undefined, projectId: p.project_id ?? undefined, kind: typed('kind') ? (p.kind as Kind) : undefined };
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
			// a project the line names but you don't have yet is made first (saves are kept in order)
			let projectId = p.project_id;
			if (p.new_project) {
				projectId = p.new_project_in ? data.subProject(p.new_project_in, p.new_project) : crypto.randomUUID();
				if (!p.new_project_in) void data.addProjects([{ id: projectId, code: p.new_project, name: p.new_project }]);
			}
			if (!projectId) return; // the line already says why (it needs a project code)
			const id = crypto.randomUUID();
			const input = {
				id,
				project_id: projectId,
				// a sub-item takes what its parent is from its parent, unless the line says otherwise
				kind: typed('kind') || !p.parent_id ? (p.kind as Kind) : null,
				title: p.title,
				due_at: new Date(`${p.due}T23:59`).toISOString(),
				est_minutes: p.minutes,
				difficulty: p.difficulty,
				parent_id: p.parent_id
			};
			const after = [...p.after];
			const make = () => {
				void data.addItems([input]);
				for (const a of after) void data.addDep(id, a);
			};
			make();
			act(m.commit_toast({ sha: sha(id), title: p.title }), { undo: () => data.deleteItem(id), redo: make });
		} else if (p.action === 'checkout' && p.project_id) {
			setHead(p.project_id);
			notify(m.commit_toast_checkout({ name: data.pathOf(p.project_id) }));
		} else if (p.action === 'merge' && p.item_id && p.after[0]) {
			void data.addDep(p.item_id, p.after[0]);
			notify(m.commit_toast_merge({ sha: sha(p.item_id), from: title(p.after[0]), to: title(p.item_id) }));
		}
		if (text.trim() && history.at(-1) !== text) history.push(text);
		if (history.length > 20) history.shift();
		at = -1;
		text = '';
		cursor = 0;
		scroll = 0;
	}

	function follow() {
		scroll = input?.scrollLeft ?? 0;
	}

</script>

<div class="commit" bind:this={card}>
	<form class="term" onsubmit={submit}>
		<div class="row">
			<div class="fieldwrap" bind:this={field}>
			<label class="field" class:shake class:bad={errors > 0}>
				<span class="sr">{m.commit_label()}</span>
				{#if headLabel}<span class="head">({headLabel})</span>{/if}<span class="prompt" aria-hidden="true">$</span>
				<span class="editor">
					<span class="mirror" aria-hidden="true" style:transform="translateX({-scroll}px)">{#each runs as r, i (i)}<span class={r.level}>{r.text}</span>{/each}{#if ghost}<span class="ghost">{ghost}</span>{/if}</span>
					<input
						bind:this={input}
						bind:value={text}
						placeholder={focused ? m.commit_hint() : m.commit_placeholder()}
						autocomplete="off"
						autocapitalize="sentences"
						spellcheck="false"
						enterkeyhint="done"
						maxlength="300"
						role="combobox"
						aria-expanded={menu}
						aria-controls="commit-sugg"
						aria-autocomplete="list"
						aria-activedescendant={menu ? `sg-${active}` : undefined}
						aria-invalid={errors > 0}
						aria-describedby="lint"
						onscroll={follow}
						oninput={() => {
							follow();
							edited();
						}}
						onkeyup={() => {
							follow();
							moved();
						}}
						onclick={() => {
							follow();
							moved();
						}}
						onfocus={() => {
							focused = true;
							moved();
						}}
						onblur={() => (focused = false)}
						{onkeydown}
					/>
				</span>
			</label>
			{#if menu}
				<ul id="commit-sugg" class="menu" class:up role="listbox" aria-label={m.commit_sugg()}>
					{#each shown as s, i (s.kind + s.insert + (s.id ?? i))}
						<li
							id="sg-{i}"
							role="option"
							aria-selected={i === active}
							class:on={i === active}
							onpointerdown={(e) => {
								e.preventDefault(); // keep the focus (and the phone's keyboard) in the line
								void accept(i);
							}}
							onpointermove={() => (active = i)}
						>
							<span class="nm">{name(s)}</span><span class="dt">{detail(s)}</span>
						</li>
					{/each}
				</ul>
			{/if}
			</div>
			<Tooltip text={m.commit_more()}><button type="button" class="btn icon-btn" aria-label={m.commit_more()} onclick={more}><Icon name="plus" size={16} /></button></Tooltip>
			<button class="btn btn-primary" disabled={!p || p.action === 'empty'}>{errors ? m.commit_errors({ count: errors }) : m.commit_button()}</button>
		</div>

		<ul id="lint" class="lint" aria-live="polite">
			{#each diags.slice(0, 4) as d, i (i)}
				<li class={d.level}><span class="lv">{d.level}</span>{lintMessage(d)}</li>
			{/each}
		</ul>

		<!-- Formats stays put; what is staged follows it on the same line, so typing never changes the card's height -->
		<div class="sub">
			<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
			<details class="formats" bind:this={formats} onkeydown={closeFormats}>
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
			{#if p?.action === 'commit' && p.title}
				<p class="staged">
					<button type="button" class="chip t" onclick={() => change('title')}>+ {p.title}</button>
					{#if project}<button type="button" class="chip" class:dflt={!typed('project')} onclick={() => change('project')}><ProjectTag {project} tip={false} /></button>{/if}
					{#if p.new_project}<button type="button" class="chip br" onclick={() => change('project')}>+ {p.new_project_in ? `${data.pathOf(p.new_project_in)}/${p.new_project}` : p.new_project}</button>{/if}
					<button type="button" class="chip" class:dflt={!typed('minutes')} onclick={() => change('minutes')}>{fmtMinutes(p.minutes)}</button>
					<button type="button" class="chip" class:dflt={!typed('due')} onclick={() => change('due')}>{relativeDay(p.due, data.today)}</button>
					<button type="button" class="chip" class:dflt={!typed('kind')} onclick={() => change('kind')}>{kindLabel(p.kind)}</button>
					{#if typed('difficulty')}<button type="button" class="chip" onclick={() => change('difficulty')}>{m.item_difficulty({ level: p.difficulty })}</button>{/if}
					{#if p.parent_id}<button type="button" class="chip" onclick={() => change('parent')}>{m.commit_staged_in({ title: title(p.parent_id) })}</button>{/if}
					{#each p.after as a (a)}<button type="button" class="chip" onclick={() => change('after')}>{m.commit_staged_after({ title: title(a) })}</button>{/each}
				</p>
			{/if}
		</div>
	</form>
</div>
<svelte:window onpointerdown={closeFormats} />

<style>
	.commit {
		font-family: ui-monospace, monospace;
		font-variant-numeric: tabular-nums;
		display: flex;
		flex-direction: column;
	}
	/* the box takes the whole tile (the page sets the card's height), so its bottom edge is the tile's */
	.commit > .term {
		flex: 1;
	}
	/* the Today page tops the box up to whole grid rows, so the gap under it stays the grid's gap */
	.term::after {
		content: '';
		display: block;
		height: var(--fill, 0px);
		margin-top: -8px; /* it is a flex item too: without this it adds a gap of its own, even at 0 */
	}
	.term {
		position: relative; /* the format guide is placed against the card */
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
	/* Empty, it still sits in the flex column and would cost one 8px gap: that is what made the folded box a few
	   pixels taller than two grid rows. It stays in the page (it is a live region), just takes no room. */
	.lint:empty {
		margin-top: -8px;
	}
	.row {
		display: flex;
		gap: 6px;
		align-items: center;
	}
	.fieldwrap {
		position: relative;
		flex: 1;
		min-width: 0;
	}
	.field {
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
	.mirror .ghost {
		color: var(--faint);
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

	.menu {
		position: absolute;
		z-index: 30;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		max-height: 252px;
		overflow-y: auto;
		margin: 0;
		padding: 4px;
		list-style: none;
		border: 1px solid var(--line-strong);
		border-radius: 10px;
		background: var(--surface);
		box-shadow: 0 8px 28px rgb(0 0 0 / 0.18);
	}
	.menu.up {
		top: auto;
		bottom: calc(100% + 4px);
	}
	.menu li {
		display: flex;
		align-items: baseline;
		gap: 12px;
		padding: 7px 10px;
		border-radius: 6px;
		font-size: 13.5px;
		cursor: pointer;
	}
	.menu li.on {
		background: var(--hover);
	}
	.nm {
		flex: none;
		max-width: 60%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text);
	}
	.dt {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--faint);
		font-size: 12.5px;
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
	.sub {
		display: flex;
		align-items: baseline;
		gap: 4px 18px;
		min-width: 0;
	}
	.sub .formats {
		flex: none;
	}
	.staged {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		flex-wrap: nowrap;
		gap: 4px 14px;
		margin: 0;
		padding: 0 4px;
		overflow: hidden;
		mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent);
		font-size: 12.5px;
		color: var(--text);
	}
	/* each chip is cut at a length of its own and ends in an ellipsis, so one long name cannot push the rest off */
	.staged .chip {
		display: block;
		flex: 0 1 auto;
		min-width: 3ch;
		max-width: 16ch;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.staged .chip.t {
		max-width: 24ch;
	}
	/* a part of the line shown as it will be read; clicking it selects it in the line, or offers it */
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		margin: 0 -6px;
		padding: 1px 6px;
		border: 0;
		border-radius: 6px;
		background: none;
		font: inherit;
		color: inherit;
		cursor: pointer;
	}
	.chip:hover {
		background: var(--hover);
	}
	.chip:focus-visible {
		outline: 2px solid var(--accent-text);
		outline-offset: 1px;
	}
	.t {
		color: var(--ok);
		display: block;
		max-width: 100%;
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
		user-select: none; /* clicking it twice must not highlight the word */
		width: fit-content;
	}
	.formats summary:hover {
		color: var(--text);
	}
	/* A panel under the card, over whatever is below it: the tile and the grid stay where they are. */
	.fmt {
		position: absolute;
		z-index: 30;
		top: calc(100% + 6px);
		left: 0;
		right: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
		max-height: min(60vh, 440px);
		overflow-y: auto;
		padding: 12px;
		border: 1px solid var(--line-strong);
		border-radius: 12px;
		background: var(--surface);
		box-shadow: var(--shadow-pop);
		font-family: inherit;
		line-height: 1.5;
		animation: fmt-in 0.22s var(--ease-out-expo);
	}
	@keyframes fmt-in {
		from {
			opacity: 0;
			transform: translateY(-6px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.fmt {
			animation: none;
		}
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

	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
