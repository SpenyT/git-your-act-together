<script lang="ts">
	import { capitalize } from '#lib/i18n.js';
	import LanguagePicker from '#lib/components/LanguagePicker.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { goto } from '$app/navigation';
	import { supabase } from '#lib/supabase.js';
	import { data } from '#lib/state/data.svelte.js';
	import { notify, ui } from '#lib/state/ui.svelte.js';
	import { DEFAULT_DAILY_MINUTES } from '#lib/state/plan-input.js';
	import { theme, toggleTheme } from '#lib/state/theme.svelte.js';
	import { addDays, dayMonth, fmtMinutes, longWeekday, shortWeekday } from '#lib/date.js';
	import ProjectTag from '#lib/components/ProjectTag.svelte';
	import ProjectDialog from '#lib/components/ProjectDialog.svelte';
	import LabelChip from '#lib/components/LabelChip.svelte';
	import { labelName } from '#lib/labels.js';
	import CalendarSources from '#lib/components/CalendarSources.svelte';
	import ConnectedApps from '#lib/components/ConnectedApps.svelte';
	import EncryptionCard from '#lib/components/EncryptionCard.svelte';
	import DevicesCard from '#lib/components/DevicesCard.svelte';
	import { smoothHeight } from '#lib/animate.js';
	import { vault } from '#lib/state/vault.svelte.js';
	import Icon from '#lib/components/Icon.svelte';
	import Select from '#lib/components/Select.svelte';
	import { matches } from '#lib/search.js';
	import { settingsSections } from '#lib/settings-index.js';
	import { page } from '$app/state';
	import { projectTree } from '#lib/projects.js';
	import Tooltip from '#lib/components/Tooltip.svelte';

	// Monday-first week; 2026-11-29 is a Sunday, so addDays(SUNDAY, wd) lands on weekday wd.
	const ORDER = [1, 2, 3, 4, 5, 6, 0];
	const SUNDAY = '2026-11-29';
	const weekdayName = (wd: number) => capitalize(longWeekday(addDays(SUNDAY, wd)));

	const minutesFor = (wd: number) => data.availability.find((a) => a.weekday === wd)?.minutes ?? DEFAULT_DAILY_MINUTES;
	let draft = $state<Record<number, number>>({});
	const shown = (wd: number) => draft[wd] ?? minutesFor(wd);
	const weekTotal = $derived(ORDER.reduce((s, wd) => s + shown(wd), 0));
	// "Every day" sets all seven at once; it reads Custom as soon as one day differs.
	const STEPS = Array.from({ length: 21 }, (_, i) => i * 30);
	const everyDay = $derived(ORDER.every((wd) => shown(wd) === shown(ORDER[0])) ? String(shown(ORDER[0])) : '');
	function setEveryDay(v: string) {
		if (v !== '') for (const wd of ORDER) void data.setAvailability(wd, +v);
	}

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

	// Search: what each card is about (its headings and help, a few words people would type for it, and
	// your own project and calendar names), folded once per change, so a keystroke only compares strings.
	let q = $state('');
	// A link to a card (from the search) scrolls there and lights it for a moment.
	$effect(() => {
		const id = page.url.hash.slice(1);
		if (!id.startsWith('set-')) return;
		q = ''; // a search must not hide the card being jumped to
		const el = document.getElementById(id);
		if (!el) return;
		const go = () => el.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
		go();
		// The cards above are still growing as their data arrives (each glides for ~360ms), which moves the
		// target mid-scroll: land again once they have settled, and light the card then, so it is seen.
		const t1 = setTimeout(() => {
			go();
			el.classList.remove('hit');
			void el.offsetWidth; // restart the animation if the card is already lit
			el.classList.add('hit');
		}, 420);
		const t2 = setTimeout(() => el.classList.remove('hit'), 420 + 2600);
		return () => {
			clearTimeout(t1);
			clearTimeout(t2);
			el.classList.remove('hit'); // a card left lit would not flash again
		};
	});
	// Scroll spy: the last card whose top has passed the top of the page says which group the sidebar lights.
	const GROUP: Record<string, string> = { 'set-off': 'set-hours', 'set-cal': 'set-hours', 'set-projects': 'set-hours', 'set-labels': 'set-hours', 'set-devices': 'set-vault', 'set-delete': 'set-export' };
	function spy() {
		if (pinned) return;
		const cards = [...document.querySelectorAll<HTMLElement>('section[id^="set-"]')];
		// The page cannot scroll the last cards up to the top, so the line that a card must pass slides from the
		// top towards the bottom of the window as the page nears its end: each card gets its turn on the way down.
		const room = document.documentElement.scrollHeight - innerHeight;
		const line = 140 + (room > 0 ? Math.min(1, Math.max(0, scrollY / room)) ** 3 : 1) * (innerHeight - 140);
		const top = cards.filter((c) => c.getBoundingClientRect().top <= line).at(-1) ?? cards[0];
		ui.settingsAt = top ? (GROUP[top.id] ?? top.id) : '';
	}
	// A link in the sidebar (or the search) names its group, and the spy keeps to it until the reader scrolls on their own.
	let pinned = false;
	$effect(() => {
		const id = page.url.hash.slice(1);
		if (!id.startsWith('set-')) return;
		pinned = true;
		ui.settingsAt = GROUP[id] ?? id;
	});
	$effect(() => {
		spy();
		const free = () => ((pinned = false), spy());
		addEventListener('scroll', spy, { passive: true });
		addEventListener('wheel', free, { passive: true });
		addEventListener('touchmove', free, { passive: true });
		addEventListener('keydown', free);
		return () => {
			removeEventListener('scroll', spy);
			removeEventListener('wheel', free);
			removeEventListener('touchmove', free);
			removeEventListener('keydown', free);
			ui.settingsAt = '';
		};
	});
	const about = $derived<Record<string, string>>(Object.fromEntries(settingsSections().map((s) => [s.id, s.hay])));
	const visible = (id: string) => matches(q, about[id]);
	const none = $derived(!Object.keys(about).some(visible));

	let editing = $state<{ open: boolean; id?: string }>({ open: false });
	const editingProject = $derived(editing.id ? data.projectById.get(editing.id) : undefined);
	/** The items in a project and the projects inside it: what deleting it takes with it. */
	const itemCount = (projectId: string) => {
		const inside = new Set(data.ws.projectSubtree(projectId));
		return data.tickets.filter((i) => inside.has(i.project_id ?? '')).length;
	};
	function removeProject(id: string, code: string) {
		const n = itemCount(id);
		if (confirm(n ? m.set_delete_project_items({ code, count: n }) : m.set_delete_project({ code }))) void data.deleteProject(id);
	}

	async function signOut() {
		await data.signOut();
		goto('/login');
	}

	// A copy of everything the account holds, decrypted here, as a JSON file.
	let exporting = $state(false);
	let exportError = $state('');
	async function exportData() {
		exporting = true;
		exportError = '';
		try {
			const { downloadMine } = await import('#lib/export.js');
			await downloadMine();
			notify(m.set_export_done());
		} catch {
			exportError = m.set_export_failed();
		} finally {
			exporting = false;
		}
	}

	// Deletes the account and, through the database's cascades, every row of the user's data.
	let deleting = $state(false);
	let deleteError = $state('');
	async function deleteAccount() {
		if (!confirm(m.set_delete_account_confirm())) return;
		deleting = true;
		deleteError = '';
		const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
		if (error) {
			deleting = false;
			deleteError = m.set_delete_account_failed();
			return;
		}
		data.unsubscribe();
		await vault.forget();
		await supabase.auth.signOut({ scope: 'local' }); // the session no longer exists on the server
		goto('/login?deleted=1');
	}
</script>

<svelte:head><title>{m.set_title()}</title></svelte:head>

<div class="app-page">
	<h1>{m.nav_settings()}</h1>

	<div class="find">
		<Icon name="search" size={16} />
		<input
			class="input"
			type="search"
			bind:value={q}
			placeholder={m.set_search_placeholder()}
			aria-label={m.set_search_placeholder()}
			onkeydown={(e) => {
				// Esc clears what is typed; once it is empty, it lets go of the box
				if (e.key === 'Escape') {
					if (q) q = '';
					else e.currentTarget.blur();
					e.stopPropagation();
				}
			}}
		/>
	</div>
	{#if none}<p class="help" role="status">{m.set_search_none({ q: q.trim() })}</p>{/if}

	<div class="cards" use:smoothHeight>
		{#if visible('hours')}
			<section id="set-hours" class="card" aria-labelledby="hours-h" use:smoothHeight={{ clip: true }}>
				<div class="card-h">
					<h2 id="hours-h">{m.set_weekly_hours()}</h2>
					<span class="meta">{m.set_a_week({ time: fmtMinutes(weekTotal) })}</span>
				</div>
				<p class="help">{m.set_weekly_help()}</p>
				<label class="every">
					<span class="label">{m.set_every_day()}</span>
					<Select
						value={everyDay}
						onchange={setEveryDay}
						ariaLabel={m.set_every_day()}
						options={[{ value: '', label: m.set_custom(), disabled: true }, ...STEPS.map((s) => ({ value: String(s), label: s ? fmtMinutes(s) : m.set_off() }))]}
					/>
				</label>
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
							<output for="wd-{wd}" class="num" class:off={!shown(wd)}>{shown(wd) ? fmtMinutes(shown(wd)) : m.set_off()}</output>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if visible('off')}
			<section id="set-off" class="card" aria-labelledby="off-h" use:smoothHeight={{ clip: true }}>
				<div class="card-h"><h2 id="off-h">{m.set_days_off()}</h2></div>
				<p class="help">{m.set_days_off_help()}</p>
				<form class="override" onsubmit={addOverride}>
					<label class="field">
						<span class="label">{m.set_date()}</span>
						<input class="input" type="date" bind:value={date} required min={data.today} />
					</label>
					<label class="field">
						<span class="label">{m.set_that_day()}</span>
						<Select
							bind:value={mode}
							ariaLabel={m.set_that_day()}
							options={[{ value: 'off', label: m.set_unavailable() }, { value: 'hours', label: m.set_different_hours() }]}
						/>
					</label>
					{#if mode === 'hours'}
						<label class="field small">
							<span class="label">{m.set_hours()}</span>
							<input class="input" type="number" bind:value={hours} min="0.5" max="16" step="0.5" required inputmode="decimal" />
						</label>
					{/if}
					<button class="btn btn-primary save">{m.set_save_date()}</button>
				</form>

				{#if upcoming.length}
					<ul class="list">
						{#each upcoming as o (o.date)}
							<li>
								<span class="d num">{shortWeekday(o.date)} {dayMonth(o.date)}</span>
								<span class="v" class:off={!o.minutes}>{o.minutes ? fmtMinutes(o.minutes) : m.set_unavailable()}</span>
								<button class="btn btn-ghost icon-btn" aria-label={m.set_remove({ date: dayMonth(o.date) })} onclick={() => data.setOverride(o.date, null)}><Icon name="x" size={16} /></button>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}

		{#if visible('cal')}
			<section id="set-cal" class="card" aria-labelledby="cal-h" use:smoothHeight={{ clip: true }}>
				<div class="card-h"><h2 id="cal-h">{m.cal_your_calendars()}</h2><span class="meta">{data.calendars.length}</span></div>
				<CalendarSources />
			</section>
		{/if}

		{#if visible('projects')}
			<section id="set-projects" class="card" aria-labelledby="projects-h" use:smoothHeight={{ clip: true }}>
				<div class="card-h">
					<h2 id="projects-h">{m.projects_title()}</h2>
					<span class="end"
						><span class="meta">{data.projects.length}</span>
						<Tooltip text={m.proj_new()}><button class="btn btn-ghost icon-btn" aria-label={m.proj_new()} onclick={() => (editing = { open: true })}><Icon name="plus" size={16} /></button></Tooltip
					></span>
				</div>
				{#if data.projects.length}
					<ul class="list">
						{#each projectTree(data.projects) as { project: c, depth } (c.id)}
							<li style:--depth={depth || null}>
								<span class="code"><ProjectTag project={c} /></span>
								<button class="v edit" aria-label={m.proj_edit_code({ code: c.code })} onclick={() => (editing = { open: true, id: c.id })}
									>{c.name} <small>{m.set_item_count({ count: itemCount(c.id) })}</small></button
								>
								<button class="btn btn-ghost icon-btn" aria-label={m.set_delete_code({ code: c.code })} onclick={() => removeProject(c.id, c.code)}><Icon name="trash" size={16} /></button>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="help">{m.set_projects_help()}</p>
				{/if}
			</section>
		{/if}

		<ProjectDialog bind:open={editing.open} project={editingProject} />

		{#if visible('labels')}
			<section id="set-labels" class="card" aria-labelledby="labels-h" use:smoothHeight={{ clip: true }}>
				<div class="card-h">
					<h2 id="labels-h">{m.labels_title()}</h2>
					<span class="end"
						><span class="meta">{data.labels.length}</span>
						<Tooltip text={m.label_new_title()}><button class="btn btn-ghost icon-btn" aria-label={m.label_new_title()} onclick={() => (ui.label = {})}><Icon name="plus" size={16} /></button></Tooltip
					></span>
				</div>
				<p class="help">{m.labels_help()}</p>
				<ul class="list">
					{#each data.labels as l (l.id)}
						<li>
							<span class="code"><LabelChip label={l} /></span>
							<button class="v edit" aria-label={m.label_edit_name({ name: labelName(l) })} onclick={() => (ui.label = { id: l.id })}
								>{l.note ?? ''} <small>{m.set_item_count({ count: data.itemLabels.filter((x) => x.label_id === l.id).length })}</small></button
							>
							<span></span>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if visible('vault')}
			<section id="set-vault" class="card" aria-labelledby="vault-h" use:smoothHeight={{ clip: true }}>
				<div class="card-h"><h2 id="vault-h">{m.set_vault_title()}</h2></div>
				<EncryptionCard />
			</section>
		{/if}

		{#if visible('devices')}
			<section id="set-devices" class="card" aria-labelledby="devices-h" use:smoothHeight={{ clip: true }}>
				<div class="card-h"><h2 id="devices-h">{m.set_devices_title()}</h2></div>
				<DevicesCard />
			</section>
		{/if}

		{#if visible('apps')}
			<section id="set-apps" class="card" aria-labelledby="apps-h" use:smoothHeight={{ clip: true }}>
				<div class="card-h"><h2 id="apps-h">{m.set_apps_title()}</h2></div>
				<ConnectedApps />
			</section>
		{/if}

		{#if visible('export')}
			<section id="set-export" class="card" aria-labelledby="export-h" use:smoothHeight={{ clip: true }}>
				<div class="card-h"><h2 id="export-h">{m.set_export_title()}</h2></div>
				<p class="help">{m.set_export_help()}</p>
				<button class="btn" disabled={exporting} onclick={exportData}><Icon name="import" size={16} />{exporting ? m.set_exporting() : m.set_export_button()}</button>
				{#if exportError}<p class="err" role="alert">{exportError}</p>{/if}
			</section>
		{/if}

		{#if visible('delete')}
			<section id="set-delete" class="card danger" aria-labelledby="delete-h">
				<div class="card-h"><h2 id="delete-h">{m.set_delete_account()}</h2></div>
				<p class="help">{m.set_delete_account_help()}</p>
				<button class="btn btn-danger" disabled={deleting} onclick={deleteAccount}><Icon name="trash" size={16} />{deleting ? m.set_deleting() : m.set_delete_my_account()}</button>
				{#if deleteError}<p class="err" role="alert">{deleteError}</p>{/if}
			</section>
		{/if}

		{#if visible('account')}
			<section id="set-account" class="card row-actions" aria-label={m.set_account()}>
				<button class="btn" onclick={toggleTheme}><Icon name={theme.current === 'dark' ? 'sun' : 'moon'} size={16} />{theme.current === 'dark' ? m.nav_light_mode() : m.nav_dark_mode()}</button>
				<LanguagePicker />
				<button class="btn" onclick={signOut}><Icon name="logout" size={16} />{m.set_sign_out()}</button>
			</section>
		{/if}
	</div>
</div>

<style>
	.app-page {
		--page-w: 760px;
	}
	.app-page h1 {
		margin-bottom: 4px;
	}
	.find {
		position: relative;
	}
	/* the page's own gap, kept now that the cards live in a wrapper */
	.cards {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	@media (min-width: 900px) {
		.cards {
			gap: 20px;
		}
	}
	.find :global(svg) {
		position: absolute;
		left: 16px;
		top: 50%;
		transform: translateY(-50%);
		color: var(--muted);
		pointer-events: none;
	}
	/* no border, no shadow: a quiet tint of the page colour toward the text colour, so it reads as a
	   slightly grey off-white in light and slightly lighter than the page in dark */
	.find input {
		width: 100%;
		height: 40px;
		padding: 0 16px 0 42px;
		border: 0;
		border-radius: 999px;
		background: color-mix(in srgb, var(--bg), var(--text) 4.5%);
		transition: background-color 0.18s;
	}
	.find input:hover {
		background: color-mix(in srgb, var(--bg), var(--text) 7%);
	}
	.find input:focus-visible {
		outline: none;
		box-shadow: none;
		background: color-mix(in srgb, var(--bg), var(--text) 7%);
	}
	.find input::-webkit-search-cancel-button {
		opacity: 0.45;
		cursor: pointer;
	}
	:global(section.hit) {
		animation: hit 2.6s ease-in-out;
	}
	/* eases in to the glow, holds a moment, then eases back out */
	@keyframes -global-hit {
		35%,
		55% {
			box-shadow: 0 0 0 4px var(--accent-wash);
			border-color: var(--accent-text);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		:global(section.hit) {
			animation: none;
		}
	}
	section[id] {
		scroll-margin-top: 72px; /* clear of the phone's top bar when a link lands on a card */
	}
	.help {
		margin: -6px 0 14px;
		color: var(--muted);
		max-width: 62ch;
	}

	.every {
		display: grid;
		grid-template-columns: 96px minmax(0, 180px);
		gap: 14px;
		align-items: center;
		margin-bottom: 10px;
	}
	.every .label {
		font-weight: 500;
		color: var(--text);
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
	/* the native date control has a width of its own on phones: let it take the column's */
	.field :global(input.input) {
		min-width: 0;
		width: 100%;
		box-sizing: border-box;
		-webkit-appearance: none;
		appearance: none;
		min-height: 40px;
	}
	@media (max-width: 520px) {
		.field {
			flex-basis: 100%;
		}
		.field.small {
			flex-basis: 100%;
		}
		.save {
			width: 100%;
		}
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
		/* a sub-project sits in under the one it belongs to */
		padding-inline-start: calc(var(--depth, 0) * 20px);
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
	.edit {
		min-height: 46px;
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.edit:hover {
		color: var(--text);
	}
	.end {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.v small {
		margin-left: 6px;
		font-size: 12.5px;
		color: var(--faint);
		white-space: nowrap;
	}
	.btn-danger {
		color: var(--danger);
		border-color: color-mix(in srgb, var(--danger) 40%, var(--line));
	}
	.btn-danger:hover:not(:disabled) {
		background: var(--danger-wash);
	}
	.err {
		margin: 10px 0 0;
		color: var(--danger);
		font-size: 13.5px;
	}
	.row-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
