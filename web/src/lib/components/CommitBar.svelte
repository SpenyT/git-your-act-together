<script lang="ts">
	// One line in, one item out: `"Lab report" 3h fri 19 MATH221`. See lib/commit.ts for the grammar.
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { notify, ui } from '#lib/state/ui.svelte.js';
	import { parseCommit } from '#lib/commit.js';
	import { addDays, fmtMinutes, relativeDay } from '#lib/date.js';
	import { kindLabel } from '#lib/labels.js';
	import CourseTag from './CourseTag.svelte';
	import Icon from './Icon.svelte';

	let text = $state('');
	const p = $derived(parseCommit(text, data.today, data.courses));
	// What will actually be saved: parsed values, or the same defaults as the full form.
	const course = $derived(data.courses.find((c) => c.id === (p.courseId ?? data.courses[0]?.id)));
	const minutes = $derived(p.minutes ?? 120);
	const due = $derived(p.due ?? addDays(data.today, 7));
	const kind = $derived(p.kind ?? 'assignment');

	function more() {
		ui.prefill = p;
		ui.adding = true;
		text = '';
	}

	function commit(e: SubmitEvent) {
		e.preventDefault();
		if (!p.title) return;
		if (!course) return more(); // no course yet: the full form creates one
		const id = crypto.randomUUID();
		void data.addItems([
			{ id, course_id: course.id, kind, title: p.title.slice(0, 120), due_at: new Date(`${due}T23:59`).toISOString(), est_minutes: minutes, difficulty: 3 }
		]);
		notify(m.commit_toast({ sha: id.slice(0, 7), title: p.title }), () => data.deleteItem(id));
		text = '';
	}
</script>

<form class="commit" onsubmit={commit}>
	<div class="row">
		<label class="field">
			<span class="sr">{m.commit_label()}</span>
			<span class="prompt" aria-hidden="true">$</span>
			<input bind:value={text} placeholder={m.commit_placeholder()} autocomplete="off" autocapitalize="sentences" spellcheck="false" enterkeyhint="done" maxlength="200" />
		</label>
		<button type="button" class="btn btn-ghost icon-btn" aria-label={m.commit_more()} title={m.commit_more()} onclick={more}><Icon name="plus" size={16} /></button>
		<button class="btn btn-primary" disabled={!p.title}>{m.commit_button()}</button>
	</div>
	<p class="staged" aria-live="polite">
		{#if p.title}
			<span class="t">+ {p.title}</span>
			{#if course}<span class:dflt={!p.courseId}><CourseTag {course} /></span>{/if}
			<span class:dflt={!p.minutes}>{fmtMinutes(minutes)}</span>
			<span class:dflt={!p.due}>{relativeDay(due, data.today)}</span>
			<span class:dflt={!p.kind}>{kindLabel(kind)}</span>
		{:else}
			<span class="dflt">{m.commit_help()}</span>
		{/if}
	</p>
</form>

<style>
	.commit {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: var(--surface);
		font-family: ui-monospace, monospace;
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
	.prompt {
		color: var(--accent-text);
		font-weight: 600;
	}
	input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: none;
		color: var(--text);
		font: inherit;
		font-size: 14px;
	}
	input:focus {
		outline: none;
	}
	input::placeholder {
		color: var(--faint);
	}
	.btn-primary {
		height: 40px;
	}
	.staged {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
		margin: 0;
		padding: 0 4px;
		min-height: 18px;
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
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
