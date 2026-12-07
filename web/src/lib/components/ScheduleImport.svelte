<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	// Class schedule import: copy a prompt, give an AI a screenshot or the timetable page's HTML,
	// paste the reply, review, save. Classes become a "Schedule" calendar of busy minutes.
	import { untrack } from 'svelte';
	import { data } from '#lib/state/data.svelte.js';
	import { notify } from '#lib/state/ui.svelte.js';
	import { addDays, daysBetween, shortWeekday } from '#lib/date.js';
	import { parseSchedule, scheduleBusy, schedulePrompt, type ClassBlock } from '#lib/schedule.js';
	import Icon from './Icon.svelte';

	const NAME = m.sched_name();
	/** What this calendar was called before it was shortened, so a re-import still replaces it. */
	const LEGACY_NAMES = ['Class schedule', 'Horaire de cours'];
	const DAY = [0, 1, 2, 3, 4, 5, 6].map((d) => shortWeekday(addDays('2026-11-29', d))); // a Sunday
	const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
	const norm = (s: string) => s.trim().toLowerCase();

	let details: HTMLDetailsElement;
	let copied = $state(false);
	let showPrompt = $state(false); // clipboard blocked: show it to copy by hand
	async function copy() {
		try {
			await navigator.clipboard.writeText(schedulePrompt(data.today));
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			showPrompt = true;
		}
	}

	let reply = $state('');
	const parsed = $derived.by(() => {
		if (!reply.trim()) return null;
		try {
			return { schedule: parseSchedule(reply), error: '' };
		} catch (e) {
			return { schedule: null, error: (e as Error).message };
		}
	});

	// Review state, reset whenever a new reply is pasted.
	let rows = $state<(ClassBlock & { include: boolean })[]>([]);
	let from = $state('');
	let to = $state('');
	let skipCodes = $state<string[]>([]);
	$effect(() => {
		const s = parsed?.schedule;
		untrack(() => {
			rows = s ? s.classes.map((c) => ({ ...c, include: true })) : [];
			from = s?.term_start && s.term_start > data.today ? s.term_start : data.today;
			to = s?.term_end ?? addDays(data.today, 105);
			skipCodes = [];
		});
	});

	const chosen = $derived(rows.filter((r) => r.include));
	const known = $derived(new Set(data.projects.map((c) => norm(c.code))));
	const missing = $derived([...new Map(chosen.filter((r) => !known.has(norm(r.code))).map((r) => [norm(r.code), r])).values()]);
	const rangeOk = $derived(!!from && !!to && from <= to && daysBetween(from, to) <= 366);
	const byDate = $derived(rangeOk ? scheduleBusy(chosen, from, to) : {});
	const days = $derived(Object.keys(byDate).length);
	const weekly = $derived(chosen.reduce((m, c) => m + (c.end - c.start) / c.every_weeks, 0));

	function save() {
		const add = missing.filter((r) => !skipCodes.includes(norm(r.code))).map((r) => ({ code: r.code, name: r.name ?? r.code }));
		if (add.length) void data.addProjects(add);
		const same = data.calendars.find((c) => !c.url && !c.url_sealed && (c.name === NAME || LEGACY_NAMES.includes(c.name))); // re-import replaces
		void data.saveCalendar({ name: NAME, url_sealed: null }, byDate, same?.id);
		notify((same ? m.sched_updated : m.sched_imported)({ days: m.days_count({ count: days }) }));
		reply = '';
		details.open = false;
	}
</script>

<details class="sched" bind:this={details}>
	<summary><Icon name="calendar" size={16} />{m.sched_summary()}</summary>
	<ol class="steps">
		<li>
			<p>{m.sched_intro()}</p>
			<button class="btn" onclick={copy}><Icon name={copied ? 'check' : 'copy'} size={15} />{copied ? m.imp_copied() : m.imp_copy()}</button>
			{#if showPrompt}<textarea class="input" rows="6" readonly aria-label={m.sched_prompt()}>{schedulePrompt(data.today)}</textarea>{/if}
		</li>
		<li>
			<label class="field">
				<span>{m.sched_paste()}</span>
				<textarea class="input" rows="4" bind:value={reply} placeholder={'{ "classes": [ … ] }'} spellcheck="false"></textarea>
			</label>
			{#if parsed?.error}<p class="err" role="alert">{parsed.error}</p>{/if}
		</li>
		{#if rows.length}
			<li>
				<p>{m.sched_check()}</p>
				<ul class="classes" aria-label={m.sched_found()}>
					{#each rows as r, i (i)}
						<li>
							<label>
								<input type="checkbox" bind:checked={r.include} />
								<span class="num when">{DAY[r.day]} {hm(r.start)}–{hm(r.end)}</span>
								<span class="what">{r.code} {r.type}{r.every_weeks === 2 ? m.sched_every_other() : ''}</span>
							</label>
						</li>
					{/each}
				</ul>
				<div class="term">
					<label class="field"><span>{m.sched_from()}</span><input class="input" type="date" bind:value={from} required /></label>
					<label class="field"><span>{m.sched_until()}</span><input class="input" type="date" bind:value={to} required min={from} /></label>
				</div>
				{#if missing.length}
					<fieldset class="new">
						<legend>{m.sched_add_projects()}</legend>
						{#each missing as r (r.code)}
							<label>
								<input
									type="checkbox"
									checked={!skipCodes.includes(norm(r.code))}
									onchange={(e) =>
										(skipCodes = e.currentTarget.checked ? skipCodes.filter((c) => c !== norm(r.code)) : [...skipCodes, norm(r.code)])}
								/>{r.code}{r.name ? ` · ${r.name}` : ''}
							</label>
						{/each}
					</fieldset>
				{/if}
				<p class="sum num">
					{#if rangeOk}{m.sched_summary_line({ hours: Math.round((weekly / 60) * 10) / 10, days: m.days_count({ count: days }) })}{:else}{m.sched_pick_term()}{/if}
				</p>
				<button class="btn btn-primary" disabled={!rangeOk || !days} onclick={save}>{m.sched_save()}</button>
			</li>
		{/if}
	</ol>
</details>

<style>
	.sched {
		margin-top: 16px;
		border: 1px solid var(--line);
		border-radius: 10px;
	}
	summary {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 10px 12px;
		font-weight: 500;
		cursor: pointer;
		border-radius: 10px;
	}
	summary:hover {
		background: var(--hover);
	}
	summary:focus-visible {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	.steps {
		margin: 0;
		padding: 4px 14px 14px 34px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.steps > li::marker {
		color: var(--faint);
		font-weight: 600;
	}
	.steps p {
		margin: 0 0 8px;
		color: var(--muted);
		max-width: 62ch;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 5px;
		flex: 1 1 150px;
		font-size: 12.5px;
		font-weight: 500;
		color: var(--muted);
	}
	textarea {
		font-family: ui-monospace, monospace;
		font-size: 12.5px;
		resize: vertical;
	}
	.err {
		margin: 8px 0 0 !important;
		color: var(--danger) !important;
		font-size: 13.5px;
	}
	.classes {
		list-style: none;
		margin: 0 0 12px;
		padding: 0;
	}
	.classes label,
	.new label {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 34px;
		cursor: pointer;
	}
	.classes li + li {
		border-top: 1px solid var(--line);
	}
	input[type='checkbox'] {
		width: 16px;
		height: 16px;
		accent-color: var(--accent);
	}
	.when {
		min-width: 128px;
		color: var(--muted);
		font-size: 13px;
	}
	.what {
		font-weight: 500;
	}
	.term {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}
	.new {
		margin: 12px 0 0;
		padding: 0;
		border: 0;
	}
	.new legend {
		padding: 0;
		margin-bottom: 2px;
		font-size: 12.5px;
		font-weight: 500;
		color: var(--muted);
	}
	.sum {
		margin: 12px 0 10px !important;
		font-size: 13px;
	}
</style>
