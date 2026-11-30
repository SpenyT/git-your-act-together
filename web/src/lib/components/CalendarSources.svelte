<script lang="ts">
	// Your calendars: import or subscribe to a calendar whose busy time comes off each day's
	// study hours. Shared by Settings and the calendar page's Import dialog.
	import { data } from '#lib/state/data.svelte.js';
	import { notify } from '#lib/state/ui.svelte.js';
	import type { Row } from '#lib/supabase.js';
	import { googleClientId } from '#lib/gis.js';
	import Icon from './Icon.svelte';
	import ScheduleImport from './ScheduleImport.svelte';

	let calError = $state('');
	let importing = $state(false);
	let calUrl = $state('');
	let refreshing = $state<string | null>(null);
	const subscribed = (c: Row<'calendars'>) => !!(c.url_sealed || c.url);
	const busyDays = (id: string) => data.busyBlocks.filter((b) => b.calendar_id === id).length;
	const fail = (err: unknown, fallback: string) => (calError = err instanceof Error ? err.message : fallback);
	const hasGoogle = $derived(data.calendars.some((c) => c.provider === 'google'));

	// Google's popup must open straight from the click, so its script loads ahead of time.
	let google = $state<typeof import('#lib/google-calendar.js')>();
	$effect(() => {
		if (!googleClientId) return;
		import('#lib/google-calendar.js').then(async (g) => {
			await g.prepareGoogle().catch(() => undefined); // retried after a failed click
			google = g;
		});
	});
	let connecting = $state(false);
	async function connect() {
		calError = '';
		connecting = true;
		try {
			if (!google) throw new Error('Google is still loading. Try again in a second.');
			const r = await google.connectGoogle();
			notify(r.count ? `Connected ${r.count} Google ${r.count === 1 ? 'calendar' : 'calendars'}. Tick the ones that count as busy.` : 'Connected, but Google shows no calendars.');
		} catch (err) {
			fail(err, "Couldn't connect Google Calendar.");
			void google?.prepareGoogle().catch(() => undefined);
		} finally {
			connecting = false;
		}
	}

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
			const same = data.calendars.find((c) => !subscribed(c) && c.name === name); // re-upload replaces
			void data.saveCalendar({ name, url_sealed: null }, r.byDate, same?.id);
			const days = Object.keys(r.byDate).length;
			notify(`${same ? 'Updated' : 'Imported'} “${name}”: busy time on ${days} ${days === 1 ? 'day' : 'days'}`);
		} catch (err) {
			fail(err, 'Could not read that calendar.');
		} finally {
			importing = false;
		}
	}

	async function subscribeUrl(e: SubmitEvent) {
		e.preventDefault();
		calError = '';
		importing = true;
		try {
			const { subscribe } = await import('#lib/subscribe.js');
			const r = await subscribe({ url: calUrl.trim() }); // the same calendar again replaces it
			notify(`${r.replaced ? 'Updated' : 'Subscribed to'} “${r.name}”: busy time on ${r.days} ${r.days === 1 ? 'day' : 'days'}`);
			calUrl = '';
		} catch (err) {
			fail(err, "Couldn't subscribe to that calendar.");
		} finally {
			importing = false;
		}
	}

	async function refreshCal(c: Row<'calendars'>) {
		calError = '';
		refreshing = c.id;
		try {
			let r: { name: string };
			if (c.provider === 'google') r = await (await import('#lib/google-calendar.js')).refreshGoogle(c);
			else {
				const { subscribe, sourceOf } = await import('#lib/subscribe.js');
				r = await subscribe(sourceOf(c)!, c.id);
			}
			notify(`Refreshed “${r.name}”`);
		} catch (err) {
			fail(err, "Couldn't refresh that calendar.");
		} finally {
			refreshing = null;
		}
	}

	async function removeCal(c: Row<'calendars'>) {
		if (!confirm(`Remove “${c.name}”? Its busy time stops affecting your plan.`)) return;
		// removing the last Google calendar also hands the access back to Google
		if (c.provider === 'google') await (await import('#lib/google-calendar.js')).disconnectGoogle(c);
		void data.removeCalendar(c.id);
	}
</script>

<p class="help">
	Import your class schedule, shifts or events. Their time comes off each day's work hours, so the plan works around
	them. Only busy time per day is saved, never event details.
</p>
<label class="btn file" class:busy={importing}>
	<Icon name="import" size={16} />{importing ? 'Reading…' : 'Import .ics file'}
	<input type="file" accept=".ics,text/calendar" onchange={importFile} disabled={importing} />
</label>
<p class="help small">In Google Calendar: Settings → Import &amp; export → Export. Apple and Outlook can export .ics too.</p>
<ScheduleImport />

{#if googleClientId}
	<div class="google">
		<button class="btn" onclick={connect} disabled={connecting}>{connecting ? 'Connecting…' : 'Connect Google Calendar'}</button>
		<p class="help small">Reads only when you're busy, never event details. Stays up to date.</p>
	</div>
{/if}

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
					<small>{c.provider === 'google' ? 'Google' : subscribed(c) ? 'Subscribed' : 'File'} · {busyDays(c.id)}&nbsp;busy {busyDays(c.id) === 1 ? 'day' : 'days'}{c.enabled ? '' : ' · off'}</small>
				</span>
				{#if subscribed(c)}
					<button class="btn btn-ghost" disabled={refreshing === c.id} onclick={() => refreshCal(c)}>
						{refreshing === c.id ? 'Refreshing…' : 'Refresh'}
					</button>
				{:else}
					<span></span>
				{/if}
				<button class="btn btn-ghost icon-btn" aria-label="Remove {c.name}" onclick={() => removeCal(c)}><Icon name="trash" size={16} /></button>
			</li>
		{/each}
	</ul>
	{#if hasGoogle}<p class="help small">Tick the calendars that should count as busy.</p>{/if}
{/if}

<style>
	.help {
		margin: -6px 0 14px;
		color: var(--muted);
		max-width: 62ch;
	}
	.help.small {
		margin: 8px 0 0;
		font-size: 12.5px;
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
	.google {
		margin-top: 16px;
	}
	.subscribe {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 10px;
		margin-top: 16px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 5px;
		flex: 1 1 260px;
	}
	.subscribe .btn {
		height: 40px;
	}
	.err {
		margin: 10px 0 0;
		color: var(--danger);
		font-size: 13.5px;
	}
	.list {
		list-style: none;
		margin: 14px 0 0;
		padding: 0;
	}
	.list li {
		display: grid;
		grid-template-columns: auto 1fr auto auto;
		gap: 12px;
		align-items: center;
		min-height: 46px;
		border-top: 1px solid var(--line);
	}
	.cal-toggle input {
		width: 16px;
		height: 16px;
		accent-color: var(--accent);
		cursor: pointer;
	}
	.v {
		color: var(--muted);
		min-width: 0;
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
		font-size: 12.5px;
		color: var(--faint);
	}
</style>
