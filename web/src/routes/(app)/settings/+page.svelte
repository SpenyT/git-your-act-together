<script lang="ts">
	import { goto } from '$app/navigation';
	import { supabase } from '#lib/supabase.js';
	import { data } from '#lib/state/data.svelte.js';
	import { DEFAULT_DAILY_MINUTES } from '#lib/state/plan-input.js';
	import { theme, toggleTheme } from '#lib/state/theme.svelte.js';
	import { notify } from '#lib/state/ui.svelte.js';
	import { addDays, dayMonth, fmtMinutes, longWeekday, shortWeekday } from '#lib/date.js';
	import CourseTag from '#lib/components/CourseTag.svelte';
	import Icon from '#lib/components/Icon.svelte';

	// Monday-first week; 2026-11-29 is a Sunday, so addDays(SUNDAY, wd) lands on weekday wd.
	const ORDER = [1, 2, 3, 4, 5, 6, 0];
	const SUNDAY = '2026-11-29';
	const weekdayName = (wd: number) => longWeekday(addDays(SUNDAY, wd));

	const minutesFor = (wd: number) => data.availability.find((a) => a.weekday === wd)?.minutes ?? DEFAULT_DAILY_MINUTES;
	let draft = $state<Record<number, number>>({});
	const shown = (wd: number) => draft[wd] ?? minutesFor(wd);
	const weekTotal = $derived(ORDER.reduce((s, wd) => s + shown(wd), 0));

	// One-off changes
	let date = $state('');
	let mode = $state<'off' | 'hours'>('off');
	let hours = $state(1);
	const upcoming = $derived(data.overrides.filter((o) => o.date >= data.today).sort((a, b) => a.date.localeCompare(b.date)));
	function addOverride(e: SubmitEvent) {
		e.preventDefault();
		void data.setOverride(date, mode === 'off' ? 0 : Math.round(hours * 60));
		date = '';
	}

	const itemCount = (courseId: string) => data.items.filter((i) => i.course_id === courseId).length;
	function removeCourse(id: string, code: string) {
		const n = itemCount(id);
		if (confirm(`Delete ${code}${n ? ` and its ${n} item${n === 1 ? '' : 's'}` : ''}? This can't be undone.`)) void data.deleteCourse(id);
	}

	// Your calendars: busy time comes off each day's study hours.
	let calError = $state('');
	let importing = $state(false);
	const busyDays = (id: string) => data.busyBlocks.filter((b) => b.calendar_id === id).length;
	async function importFile(e: Event & { currentTarget: HTMLInputElement }) {
		const file = e.currentTarget.files?.[0];
		e.currentTarget.value = '';
		if (!file) return;
		calError = '';
		importing = true;
		try {
			const { parseBusy, BUSY_DAYS } = await import('#lib/busy.js'); // ical.js loads only when needed
			const r = parseBusy(await file.text(), data.today);
			if (!r.occurrences) {
				calError = `No events found in the next ${Math.round(BUSY_DAYS / 30)} months in “${file.name}”.`;
				return;
			}
			const name = r.name ?? file.name.replace(/\.ics$/i, '');
			const same = data.calendars.find((c) => !c.url && c.name === name); // re-upload replaces
			void data.saveCalendar({ name, url: null }, r.byDate, same?.id);
			const days = Object.keys(r.byDate).length;
			notify(`${same ? 'Updated' : 'Imported'} “${name}”: busy time on ${days} ${days === 1 ? 'day' : 'days'}`);
		} catch (err) {
			calError = err instanceof Error ? err.message : 'Could not read that calendar.';
		} finally {
			importing = false;
		}
	}
	let calUrl = $state('');
	let refreshing = $state<string | null>(null);
	async function subscribeUrl(e: SubmitEvent) {
		e.preventDefault();
		calError = '';
		importing = true;
		try {
			const { subscribe } = await import('#lib/subscribe.js');
			const same = data.calendars.find((c) => c.url === calUrl.trim());
			const r = await subscribe(calUrl.trim(), same?.id);
			notify(`Subscribed to “${r.name}”: busy time on ${r.days} ${r.days === 1 ? 'day' : 'days'}`);
			calUrl = '';
		} catch (err) {
			calError = err instanceof Error ? err.message : "Couldn't subscribe to that calendar.";
		} finally {
			importing = false;
		}
	}
	async function refreshCal(id: string, url: string) {
		calError = '';
		refreshing = id;
		try {
			const { subscribe } = await import('#lib/subscribe.js');
			const r = await subscribe(url, id);
			notify(`Refreshed “${r.name}”`);
		} catch (err) {
			calError = err instanceof Error ? err.message : "Couldn't refresh that calendar.";
		} finally {
			refreshing = null;
		}
	}

	function removeCal(id: string, name: string) {
		if (confirm(`Remove “${name}”? Its busy time stops affecting your plan.`)) void data.removeCalendar(id);
	}

	async function signOut() {
		data.unsubscribe();
		await supabase.auth.signOut();
		goto('/login');
	}
</script>

<svelte:head><title>Settings · Git your act together</title></svelte:head>

<div class="page">
	<h1>Settings</h1>

	<section class="card" aria-labelledby="hours-h">
		<div class="card-h">
			<h2 id="hours-h">Weekly hours</h2>
			<span class="meta">{fmtMinutes(weekTotal)} a week</span>
		</div>
		<p class="help">How long you can study on each day of a normal week. The plan never goes over this.</p>
		<ul class="week">
			{#each ORDER as wd (wd)}
				<li>
					<label for="wd-{wd}">{weekdayName(wd)}</label>
					<input
						id="wd-{wd}"
						type="range"
						min="0"
						max="600"
						step="30"
						value={shown(wd)}
						style="--fill: {(shown(wd) / 600) * 100}%"
						oninput={(e) => (draft[wd] = +e.currentTarget.value)}
						onchange={(e) => {
							data.setAvailability(wd, +e.currentTarget.value);
							delete draft[wd];
						}}
					/>
					<output for="wd-{wd}" class="num" class:off={!shown(wd)}>{shown(wd) ? fmtMinutes(shown(wd)) : 'Off'}</output>
				</li>
			{/each}
		</ul>
	</section>

	<section class="card" aria-labelledby="off-h">
		<div class="card-h"><h2 id="off-h">Days off and changes</h2></div>
		<p class="help">Away, working a shift, or have a free day? Change one date without touching your week.</p>
		<form class="override" onsubmit={addOverride}>
			<label class="field">
				<span class="label">Date</span>
				<input class="input" type="date" bind:value={date} required min={data.today} />
			</label>
			<label class="field">
				<span class="label">That day</span>
				<select class="input" bind:value={mode}>
					<option value="off">Unavailable</option>
					<option value="hours">Different hours</option>
				</select>
			</label>
			{#if mode === 'hours'}
				<label class="field small">
					<span class="label">Hours</span>
					<input class="input" type="number" bind:value={hours} min="0.5" max="16" step="0.5" required inputmode="decimal" />
				</label>
			{/if}
			<button class="btn btn-primary save">Save date</button>
		</form>

		{#if upcoming.length}
			<ul class="list">
				{#each upcoming as o (o.date)}
					<li>
						<span class="d num">{shortWeekday(o.date)} {dayMonth(o.date)}</span>
						<span class="v" class:off={!o.minutes}>{o.minutes ? fmtMinutes(o.minutes) : 'Unavailable'}</span>
						<button class="btn btn-ghost icon-btn" aria-label="Remove {dayMonth(o.date)}" onclick={() => data.setOverride(o.date, null)}><Icon name="x" size={16} /></button>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section class="card" aria-labelledby="cal-h">
		<div class="card-h"><h2 id="cal-h">Your calendars</h2><span class="meta">{data.calendars.length}</span></div>
		<p class="help">
			Import your class schedule, shifts or events. Their time comes off each day's study hours, so the plan works around
			them. Only busy time per day is saved, never event details.
		</p>
		<label class="btn file" class:busy={importing}>
			<Icon name="import" size={16} />{importing ? 'Reading…' : 'Import .ics file'}
			<input type="file" accept=".ics,text/calendar" onchange={importFile} disabled={importing} />
		</label>
		<p class="help small">In Google Calendar: Settings → Import &amp; export → Export. Apple and Outlook can export .ics too.</p>

		<form class="subscribe" onsubmit={subscribeUrl}>
			<label class="field">
				<span class="label">Or subscribe by address (stays up to date)</span>
				<input class="input" type="url" bind:value={calUrl} required placeholder="https://calendar.google.com/…/basic.ics" autocomplete="off" />
			</label>
			<button class="btn" disabled={importing}>Subscribe</button>
		</form>
		<p class="help small">
			Google Calendar: Settings → your calendar → Integrate calendar → “Secret address in iCal format”. Keep that address
			private; anyone with it can see your events.
		</p>
		{#if calError}<p class="err" role="alert">{calError}</p>{/if}

		{#if data.calendars.length}
			<ul class="list">
				{#each data.calendars as c (c.id)}
					<li>
						<label class="cal-toggle">
							<input type="checkbox" checked={c.enabled} onchange={(e) => data.setCalendarEnabled(c.id, e.currentTarget.checked)} aria-label="Use {c.name}" />
						</label>
						<span class="v">
							<span class="cname" class:off={!c.enabled}>{c.name}</span>
							<small>{c.url ? 'Subscribed' : 'File'} · {busyDays(c.id)}&nbsp;busy {busyDays(c.id) === 1 ? 'day' : 'days'}{c.enabled ? '' : ' · off'}</small>
						</span>
						{#if c.url}
							<button class="btn btn-ghost" disabled={refreshing === c.id} onclick={() => refreshCal(c.id, c.url!)}>
								{refreshing === c.id ? 'Refreshing…' : 'Refresh'}
							</button>
						{/if}
						<button class="btn btn-ghost icon-btn" aria-label="Remove {c.name}" onclick={() => removeCal(c.id, c.name)}><Icon name="trash" size={16} /></button>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section class="card" aria-labelledby="courses-h">
		<div class="card-h"><h2 id="courses-h">Courses</h2><span class="meta">{data.courses.length}</span></div>
		{#if data.courses.length}
			<ul class="list">
				{#each data.courses as c (c.id)}
					<li>
						<span class="code"><CourseTag course={c} /></span>
						<span class="v">{c.name} <small>{itemCount(c.id)}&nbsp;{itemCount(c.id) === 1 ? 'item' : 'items'}</small></span>
						<button class="btn btn-ghost icon-btn" aria-label="Delete {c.code}" onclick={() => removeCourse(c.id, c.code)}><Icon name="trash" size={16} /></button>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="help">Courses appear here when you add your first item.</p>
		{/if}
	</section>

	<section class="card row-actions" aria-label="Account">
		<button class="btn" onclick={toggleTheme}><Icon name={theme.current === 'dark' ? 'sun' : 'moon'} size={16} />{theme.current === 'dark' ? 'Light mode' : 'Dark mode'}</button>
		<button class="btn" onclick={signOut}><Icon name="logout" size={16} />Sign out</button>
	</section>
</div>

<style>
	.page {
		max-width: 760px;
		margin: 0 auto;
		padding: 20px 16px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	h1 {
		margin: 0 0 4px;
		font-size: 24px;
		font-weight: 600;
		letter-spacing: -0.025em;
	}
	.help {
		margin: -6px 0 14px;
		color: var(--muted);
		max-width: 62ch;
	}

	.week {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.week li {
		display: grid;
		grid-template-columns: 96px 1fr 56px;
		gap: 14px;
		align-items: center;
		height: 44px;
		border-top: 1px solid var(--line);
	}
	.week label {
		font-weight: 500;
	}
	/* range: a slim track that fills with the signal colour up to the thumb */
	input[type='range'] {
		appearance: none;
		width: 100%;
		height: 4px;
		border-radius: 2px;
		background: linear-gradient(to right, var(--accent) var(--fill), var(--line-strong) var(--fill));
		cursor: pointer;
	}
	input[type='range']::-webkit-slider-thumb {
		appearance: none;
		width: 16px;
		height: 16px;
		border-radius: 50%;
		background: var(--text);
		border: 3px solid var(--surface);
		box-shadow: 0 0 0 1px var(--line-strong);
		transition: transform 0.15s ease-out;
	}
	input[type='range']::-moz-range-thumb {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--text);
		border: 3px solid var(--surface);
		box-shadow: 0 0 0 1px var(--line-strong);
	}
	input[type='range']:hover::-webkit-slider-thumb {
		transform: scale(1.15);
	}
	output {
		text-align: right;
		font-weight: 600;
	}
	.off {
		color: var(--faint);
	}

	.override {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		align-items: flex-end;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 5px;
		flex: 1 1 160px;
	}
	.field.small {
		flex: 0 1 100px;
	}
	.save {
		height: 40px;
	}

	.list {
		list-style: none;
		margin: 14px 0 0;
		padding: 0;
	}
	.list li {
		display: grid;
		grid-template-columns: auto 1fr auto;
		gap: 12px;
		align-items: center;
		min-height: 46px;
		border-top: 1px solid var(--line);
	}
	.d {
		font-weight: 500;
	}
	.v {
		color: var(--muted);
	}
	/* same hierarchy as the dashboard: code bold, name muted */
	.code :global(.tag) {
		color: var(--text);
		font-size: 13.5px;
		font-weight: 600;
	}
	.v small {
		margin-left: 6px;
		font-size: 12.5px;
		color: var(--faint);
		white-space: nowrap;
	}
	.subscribe {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 10px;
		margin-top: 16px;
	}
	.subscribe .field {
		flex: 1 1 260px;
	}
	.subscribe .btn {
		height: 40px;
	}
	.list li:has(.cal-toggle) {
		grid-template-columns: auto 1fr auto auto;
	}
	.file {
		position: relative;
		cursor: pointer;
	}
	.file input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.file:focus-within {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	.file.busy {
		opacity: 0.6;
	}
	.help.small {
		margin: 8px 0 0;
		font-size: 12.5px;
	}
	.err {
		margin: 10px 0 0;
		color: var(--danger);
		font-size: 13.5px;
	}
	.cal-toggle input {
		width: 16px;
		height: 16px;
		accent-color: var(--accent);
		cursor: pointer;
	}
	.cname {
		color: var(--text);
		font-weight: 500;
	}
	.cname.off {
		color: var(--muted);
		text-decoration: line-through;
	}
	.v small {
		display: block;
		margin: 0;
	}
	.row-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	@media (min-width: 900px) {
		.page {
			padding: 28px 32px;
		}
	}
</style>
