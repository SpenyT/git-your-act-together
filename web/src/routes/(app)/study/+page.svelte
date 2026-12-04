<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import { data } from '#lib/state/data.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { record } from '#lib/state/history.js';
	import { fmtMinutes } from '#lib/date.js';
	import { RINGERS, isSong, ring } from '#lib/sound.js';
	import { embedOf } from '#lib/media.js';
	import { prefs, savePrefs, type Scene } from '#lib/state/timer-prefs.svelte.js';
	import FocusScene from '#lib/components/FocusScene.svelte';
	import MusicConnect from '#lib/components/MusicConnect.svelte';
	import {
		PRESETS,
		breakNow,
		clock,
		elapsed,
		extend,
		finish,
		isIdle,
		pause,
		phaseMs,
		presetOf,
		remaining,
		skipBreak,
		start,
		type Method
	} from '#lib/timer.js';
	import CourseTag from '#lib/components/CourseTag.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Select from '#lib/components/Select.svelte';
	import StudyTodo from '#lib/components/StudyTodo.svelte';

	const s = $derived(data.study);
	const now = $derived(s.started_at ? ui.now : Date.now()); // the layout ticks ui.now while running
	const focus = $derived(s.phase === 'focus');
	const open = $derived(phaseMs(s) === Infinity);
	const spent = $derived(elapsed(s, now));
	const shown = $derived(s.count_up || open ? spent : remaining(s, now));
	// one lap of the ring per hour for the stopwatch
	const frac = $derived(open ? (spent % 3_600_000) / 3_600_000 : Math.min(1, spent / phaseMs(s)));

	// What to study: picked, else ?item= from a Start link, else the first thing planned today.
	const todays = $derived(data.plan.days[0]?.date === data.today ? data.plan.days[0].chunks : []);
	const openItems = $derived(
		data.items.filter((i) => !i.done_at).sort((a, b) => a.due_at.localeCompare(b.due_at))
	);
	const planned = $derived(openItems.filter((i) => todays.some((c) => c.item_id === i.id)));
	const later = $derived(openItems.filter((i) => !todays.some((c) => c.item_id === i.id)));
	// The item stays put once a focus run has time on it, so the minutes go where they were spent.
	const locked = $derived(focus && !isIdle(s));
	// The picker lists each item under the course it belongs to, as the course tag then the title.
	const itemOptions = $derived([
		...(openItems.length ? [] : [{ value: '', label: m.timer_nothing() }]),
		...planned.map((i) => ({ value: i.id, label: i.title, course: data.courseById.get(i.course_id), group: m.timer_planned_today() })),
		...later.map((i) => ({
			value: i.id,
			label: i.title,
			course: data.courseById.get(i.course_id),
			group: planned.length ? m.timer_everything_else() : m.timer_your_items()
		}))
	]);
	$effect(() => {
		const want = page.url.searchParams.get('item');
		untrack(() => {
			if (want && want !== s.item_id && !locked && data.itemById.has(want)) data.setStudy({ patch: { item_id: want } });
		});
	});
	const itemId = $derived(s.item_id && data.itemById.has(s.item_id) ? s.item_id : (todays[0]?.item_id ?? ''));
	const item = $derived(data.itemById.get(itemId));
	const plannedMin = $derived(todays.find((c) => c.item_id === itemId)?.minutes ?? 0);
	const loggedMin = $derived(
		data.logs.filter((l) => l.item_id === itemId && l.date === data.today).reduce((m, l) => m + l.minutes, 0)
	);

	const act = (f: typeof start) => data.setStudy(f(s, Date.now()));
	// +5 / +10 / +30: more time on this phase. Quiet (no toast), but Ctrl+Z takes it back.
	function addTime(minutes: number) {
		const before = s.extra_ms;
		const after = extend(s, minutes).patch.extra_ms;
		if (after === undefined || after === before) return;
		void data.setStudy({ patch: { extra_ms: after } });
		record({ label: m.timer_added_label({ n: minutes }), undo: () => data.setStudy({ patch: { extra_ms: before } }), redo: () => data.setStudy({ patch: { extra_ms: after } }) });
	}
	function begin() {
		if (!itemId) return;
		data.setStudy({ patch: { ...start(s, Date.now()).patch, item_id: itemId } });
	}

	const status = $derived.by(() => {
		if (!focus) return s.phase === 'long' ? m.timer_status_long_break() : m.timer_status_break();
		if (isIdle(s)) return s.round ? m.timer_status_break_over() : m.timer_status_ready();
		return s.started_at ? m.timer_status_focus() : m.timer_status_paused();
	});
	const roundText = $derived(
		focus && !open && s.long_every > 1 ? m.timer_round({ n: (s.round % s.long_every) + 1, total: s.long_every }) : ''
	);

	// Method: a preset, or custom lengths.
	let customPicked = $state(false);
	const preset = $derived(customPicked ? undefined : presetOf(s));
	const setMethod = (m: Partial<Method>) => data.setStudy({ patch: m });
	function num(e: Event & { currentTarget: HTMLInputElement }, key: keyof Method, min: number, max: number) {
		const v = Math.round(+e.currentTarget.value);
		if (Number.isFinite(v)) setMethod({ [key]: Math.min(max, Math.max(min, v)) });
	}

	// Focus mode: the timer fills the screen over a looping scene. Fullscreen where the browser
	// allows it; the fixed overlay is the whole thing where it doesn't.
	let focusMode = $state(false);
	const SCENES: { id: Scene; label: () => string }[] = [
		{ id: 'city', label: m.timer_scene_city },
		{ id: 'forest', label: m.timer_scene_forest },
		{ id: 'beach', label: m.timer_scene_beach },
		{ id: 'plain', label: m.timer_scene_plain }
	];
	const SPEEDS: { v: number; label: () => string }[] = [
		{ v: 0, label: m.timer_speed_still },
		{ v: 0.5, label: m.timer_speed_calm },
		{ v: 1, label: m.timer_speed_lively }
	];
	function enterFocus() {
		focusMode = true;
		void document.documentElement.requestFullscreen?.().catch(() => {});
	}
	function exitFocus() {
		focusMode = false;
		if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
	}
	function onFullscreen() {
		if (!document.fullscreenElement) focusMode = false; // Esc in fullscreen
	}
	function onKey(e: KeyboardEvent) {
		// no fullscreen to leave (iOS): Esc closes the overlay, unless it is closing the item list
		if (e.key === 'Escape' && focusMode && !document.fullscreenElement && !document.querySelector(':popover-open')) exitFocus();
	}
	$effect(() => () => {
		if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
	});

	// The ringer: a built-in tone, or a YouTube link played in a player that stays on screen.
	let songPicked = $state(false);
	const songMode = $derived(songPicked || isSong(s.sound));
	let songText = $state(isSong(data.study.sound) ? data.study.sound : '');
	let songErr = $state('');
	function saveSong() {
		const t = songText.trim();
		if (!t) return (songErr = '');
		const e = t.length <= 300 ? embedOf(t) : null;
		if (!e) return (songErr = m.timer_song_bad());
		if (e.kind === 'spotify') return (songErr = m.timer_song_spotify());
		songErr = '';
		data.setStudy({ patch: { sound: t } });
	}
	const previewTone = () => ring(isSong(s.sound) ? 'chime' : s.sound);

	// Study music: a link kept on this device; the player lives in the app shell (MediaDock).
	let musicText = $state(prefs.music);
	let musicErr = $state('');
	function saveMusic() {
		const t = musicText.trim();
		if (!t) return savePrefs({ music: '', musicOpen: false }), (musicErr = '');
		if (t.length > 300 || !embedOf(t)) return (musicErr = m.timer_music_bad());
		musicErr = '';
		savePrefs({ music: t, musicOpen: true });
	}
</script>

<svelte:document onfullscreenchange={onFullscreen} />
<svelte:window onkeydown={onKey} />

<svelte:head>
	<title>{s.started_at ? m.timer_running_title({ clock: clock(shown), status }) : m.timer_page_title()}</title>
</svelte:head>

<div class="app-page">
	<h1>{m.nav_timer()}</h1>

	<section class="card timer" class:break={!focus} class:focus-mode={focusMode} aria-labelledby="timer-h">
		<h2 id="timer-h" class="sr-only">{m.timer_heading()}</h2>
		{#if focusMode}
			<FocusScene scene={prefs.scene} speed={prefs.speed} dim={prefs.dim} />
			<div class="fm-bar dark">
				<fieldset class="seg">
					<legend class="sr-only">{m.timer_scene()}</legend>
					{#each SCENES as sc (sc.id)}
						<label><input type="radio" name="scene" checked={prefs.scene === sc.id} onchange={() => savePrefs({ scene: sc.id })} /><span>{sc.label()}</span></label>
					{/each}
				</fieldset>
				<fieldset class="seg">
					<legend class="sr-only">{m.timer_speed()}</legend>
					{#each SPEEDS as sp (sp.v)}
						<label><input type="radio" name="speed" checked={prefs.speed === sp.v} onchange={() => savePrefs({ speed: sp.v })} /><span>{sp.label()}</span></label>
					{/each}
				</fieldset>
				<label class="dim"><span>{m.timer_dim()}</span><input type="range" min="0" max="0.7" step="0.05" value={prefs.dim} oninput={(e) => savePrefs({ dim: +e.currentTarget.value })} /></label>
				<button class="btn" onclick={exitFocus}><Icon name="x" size={16} />{m.timer_focus_exit()}</button>
			</div>
		{:else}
			<button class="btn btn-ghost icon-btn fm-btn" aria-label={m.timer_focus_mode()} title={m.timer_focus_mode()} onclick={enterFocus}><Icon name="expand" size={18} /></button>
		{/if}
		<div class="stage" class:dark={focusMode}>

		<label class="field what">
			<span class="label">{m.timer_working_on()}</span>
			<Select
				value={itemId}
				disabled={locked}
				ariaLabel={m.timer_working_on()}
				options={itemOptions}
				onchange={(v) => data.setStudy({ patch: { item_id: v || null } })}
			/>
		</label>
		{#if item}
			<p class="meta-row">
				<CourseTag course={data.courseById.get(item.course_id)} />
				<span class="num">{plannedMin ? m.timer_planned_min({ time: fmtMinutes(plannedMin) }) : m.timer_not_planned()}{loggedMin ? m.timer_done_suffix({ time: fmtMinutes(loggedMin) }) : ''}</span>
			</p>
		{/if}

		<div class="dial" style="--frac: {frac}">
			<svg viewBox="0 0 200 200" aria-hidden="true">
				<circle class="track" cx="100" cy="100" r="92" />
				<circle class="arc" cx="100" cy="100" r="92" pathLength="1" />
			</svg>
			<div class="face">
				<p class="status">{status}</p>
				<p class="time num" role="timer" aria-label={(s.count_up || open ? m.timer_clock_spent : m.timer_clock_left)({ status, clock: clock(shown) })}>{clock(shown)}</p>
				<p class="round">{roundText || (open && focus ? m.timer_stopwatch() : '')}</p>
			</div>
		</div>

		{#if !isIdle(s) && !open}
			<div class="more" role="group" aria-label={m.timer_add_group()}>
				{#each [5, 10, 30] as n (n)}
					<button class="btn btn-ghost" aria-label={m.timer_add_label({ n })} onclick={() => addTime(n)}>+{n}</button>
				{/each}
			</div>
		{/if}

		<div class="actions">
			{#if isIdle(s)}
				<button class="btn btn-primary big" disabled={!itemId} onclick={begin}><Icon name="play" size={16} />{m.timer_start()}</button>
			{:else}
				{#if s.started_at}
					<button class="btn btn-primary big" onclick={() => act(pause)}><Icon name="pause" size={16} />{m.timer_pause()}</button>
				{:else}
					<button class="btn btn-primary big" onclick={() => act(start)}><Icon name="play" size={16} />{m.timer_resume()}</button>
				{/if}
				{#if focus}
					<button class="btn" onclick={() => act(breakNow)}>{m.timer_break_now()}</button>
				{:else}
					<button class="btn" onclick={() => act(skipBreak)}>{m.timer_skip_break()}</button>
				{/if}
				<button class="btn btn-ghost" onclick={() => act(finish)}>{focus ? m.timer_finish() : m.timer_end_session()}</button>
			{/if}
		</div>
		{#if !itemId && openItems.length === 0}
			<p class="hint fm-hide">{m.timer_hint_add()}</p>
		{:else if focus && !isIdle(s)}
			<p class="hint fm-hide">{m.timer_hint_running()}</p>
		{/if}

		<fieldset class="seg show fm-hide" disabled={open}>
			<legend class="sr-only">{m.timer_clock_shows()}</legend>
			<label><input type="radio" name="show" checked={!s.count_up && !open} onchange={() => data.setStudy({ patch: { count_up: false } })} /><span>{m.timer_time_left()}</span></label>
			<label><input type="radio" name="show" checked={s.count_up || open} onchange={() => data.setStudy({ patch: { count_up: true } })} /><span>{m.timer_time_spent()}</span></label>
		</fieldset>
		</div>
	</section>

	<StudyTodo {itemId} {locked} pick={(id) => data.setStudy({ patch: { item_id: id } })} />

	<section class="card" aria-labelledby="method-h">
		<div class="card-h"><h2 id="method-h">{m.timer_method()}</h2><span class="meta">{preset?.name ?? m.timer_custom()}</span></div>
		<div class="methods">
			{#each PRESETS as p (p.name)}
				<label class="method">
					<input type="radio" name="method" checked={preset?.name === p.name} onchange={() => ((customPicked = false), setMethod(p.method))} />
					<span><b>{p.name}</b><small>{p.hint}</small></span>
				</label>
			{/each}
			<label class="method">
				<input type="radio" name="method" checked={!preset} onchange={() => (customPicked = true)} />
				<span><b>{m.timer_custom()}</b><small>{m.timer_custom_hint()}</small></span>
			</label>
		</div>
		{#if !preset}
			<div class="custom">
				<label class="field">
					<span class="label">{m.timer_focus_min()}</span>
					<input class="input num" type="number" min="0" max="600" value={s.focus_min} inputmode="numeric" onchange={(e) => num(e, 'focus_min', 0, 600)} />
				</label>
				<label class="field">
					<span class="label">{m.timer_break_min()}</span>
					<input class="input num" type="number" min="1" max="120" value={s.short_min} inputmode="numeric" onchange={(e) => num(e, 'short_min', 1, 120)} />
				</label>
				<label class="field">
					<span class="label">{m.timer_long_break_min()}</span>
					<input class="input num" type="number" min="1" max="120" value={s.long_min} inputmode="numeric" onchange={(e) => num(e, 'long_min', 1, 120)} />
				</label>
				<label class="field">
					<span class="label">{m.timer_long_every()}</span>
					<input class="input num" type="number" min="1" max="12" value={s.long_every} inputmode="numeric" onchange={(e) => num(e, 'long_every', 1, 12)} />
				</label>
			</div>
		{/if}
	</section>

	<section class="card" aria-labelledby="ring-h">
		<div class="card-h"><h2 id="ring-h">{m.timer_ringer()}</h2></div>
		<p class="help">{m.timer_ringer_help()}</p>
		<fieldset class="seg">
			<legend class="sr-only">{m.timer_ringer()}</legend>
			{#each RINGERS as r (r.id)}
				<label>
					<input type="radio" name="ring" checked={!songMode && s.sound === r.id} onchange={() => ((songPicked = false), data.setStudy({ patch: { sound: r.id } }), ring(r.id))} />
					<span>{r.label}</span>
				</label>
			{/each}
			<label>
				<input type="radio" name="ring" checked={songMode} onchange={() => (songPicked = true)} />
				<span>{m.timer_song()}</span>
			</label>
		</fieldset>
		{#if songMode}
			<div class="row">
				<input class="input" type="url" aria-label={m.timer_song_label()} placeholder={m.timer_song_label()} bind:value={songText} onchange={saveSong} />
				<button class="btn" disabled={!isSong(s.sound)} onclick={() => ring(s.sound)}>{m.timer_song_test()}</button>
			</div>
			{#if songErr}<p class="err" role="alert">{songErr}</p>{/if}
			<p class="help sm">{m.timer_song_help()}</p>
		{/if}
		<label class="vol">
			<span>{m.timer_volume()}</span>
			<input type="range" min="0" max="1" step="0.05" value={prefs.volume} oninput={(e) => savePrefs({ volume: +e.currentTarget.value })} onchange={previewTone} />
		</label>
	</section>

	<section class="card" aria-labelledby="music-h">
		<div class="card-h"><h2 id="music-h">{m.timer_music()}</h2></div>
		<p class="help">{m.timer_music_help()}</p>
		<div class="row">
			<input class="input" type="url" aria-label={m.timer_music_link()} placeholder={m.timer_music_link()} bind:value={musicText} onchange={saveMusic} />
			{#if prefs.music}
				<button class="btn" onclick={() => savePrefs({ musicOpen: !prefs.musicOpen })}>{prefs.musicOpen ? m.timer_music_close() : m.timer_music_open()}</button>
				<button class="btn btn-ghost" onclick={() => ((musicText = ''), saveMusic())}>{m.timer_music_remove()}</button>
			{/if}
		</div>
		{#if musicErr}<p class="err" role="alert">{musicErr}</p>{/if}
		<MusicConnect current={prefs.music} onpick={(link) => ((musicText = link), saveMusic())} />
		<p class="help sm">
			{m.timer_music_terms()}
			<a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">YouTube Terms of Service</a> ·
			<a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google Privacy Policy</a> ·
			<a href="https://www.spotify.com/legal/end-user-agreement/" target="_blank" rel="noopener noreferrer">Spotify</a>
		</p>
	</section>
</div>

<style>
	.app-page {
		--page-w: 760px;
	}
	.help {
		margin: -6px 0 14px;
		color: var(--muted);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.timer {
		position: relative;
	}
	.stage {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 14px;
	}
	.fm-btn {
		position: absolute;
		top: 10px;
		right: 10px;
		z-index: 1;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-bottom: 8px;
	}
	.row .input {
		flex: 1 1 220px;
		min-width: 0;
	}
	.err {
		margin: 0 0 8px;
		color: var(--danger);
		font-size: 13px;
	}
	.help.sm {
		margin: 4px 0 0;
		font-size: 12.5px;
	}
	.vol {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-top: 14px;
		color: var(--muted);
		font-size: 13px;
	}
	.vol input {
		width: min(220px, 100%);
		accent-color: var(--accent-fill);
	}

	/* focus mode: fills the screen over a scene; the timer sits on a frosted panel */
	.dark {
		--text: #f2f4f7;
		--muted: #c6cbd3;
		--faint: #c6cbd3;
		--bg: rgb(0 0 0 / 0.32);
		--raised: rgb(255 255 255 / 0.14);
		--hover: rgb(255 255 255 / 0.18);
		--line: rgb(255 255 255 / 0.22);
		--line-strong: rgb(255 255 255 / 0.4);
		--control-line: rgb(255 255 255 / 0.4);
		--surface: rgb(12 14 24 / 0.7);
		--accent-fill: #c8f65d;
		color: var(--text);
	}
	.focus-mode {
		position: fixed;
		inset: 0;
		z-index: 25;
		display: flex;
		align-items: center;
		justify-content: center;
		margin: 0;
		padding: 64px 16px 16px;
		border: 0;
		border-radius: 0;
		background: #0b0c0e;
		overflow: hidden;
	}
	.focus-mode .stage {
		position: relative;
		z-index: 1;
		width: min(100%, 460px);
		max-height: 100%;
		overflow-y: auto;
		padding: 26px 22px;
		border: 1px solid var(--line);
		border-radius: 20px;
		background: rgb(10 12 20 / 0.58);
		backdrop-filter: blur(14px);
	}
	.focus-mode .dial {
		width: min(340px, 70vw, 46vh);
	}
	.focus-mode .fm-hide {
		display: none;
	}
	.fm-bar {
		position: absolute;
		top: 12px;
		left: 12px;
		right: 12px;
		z-index: 2;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 8px;
		color: var(--text);
	}
	.fm-bar .seg {
		background: rgb(10 12 20 / 0.6);
		backdrop-filter: blur(10px);
	}
	.fm-bar .btn {
		background: rgb(10 12 20 / 0.6);
		backdrop-filter: blur(10px);
		color: var(--text);
	}
	.dim {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0 12px;
		height: 38px;
		border: 1px solid var(--line);
		border-radius: 9px;
		background: rgb(10 12 20 / 0.6);
		backdrop-filter: blur(10px);
		font-size: 13px;
	}
	.dim input {
		width: 90px;
		accent-color: var(--accent-fill);
	}
	.what {
		width: 100%;
		max-width: 420px;
	}
	.meta-row {
		margin: -6px 0 0;
		display: flex;
		gap: 10px;
		align-items: center;
		font-size: 12.5px;
		color: var(--muted);
	}

	.dial {
		position: relative;
		width: min(300px, 78vw);
		aspect-ratio: 1;
		margin: 6px 0;
	}
	.dial svg {
		width: 100%;
		height: 100%;
		transform: rotate(-90deg);
	}
	.dial circle {
		fill: none;
		stroke-width: 7;
	}
	.track {
		stroke: var(--raised);
	}
	.arc {
		stroke: var(--accent-fill);
		stroke-linecap: round;
		stroke-dasharray: 1;
		stroke-dashoffset: calc(1 - var(--frac));
		transition: stroke-dashoffset 1s linear;
	}
	.break .arc {
		stroke: var(--ok);
	}
	.face {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
	}
	.face p {
		margin: 0;
	}
	.status {
		font-size: 13px;
		font-weight: 500;
		color: var(--muted);
		text-transform: uppercase;
		letter-spacing: 0.08em;
	}
	.time {
		font-size: clamp(44px, 14vw, 64px);
		font-weight: 600;
		letter-spacing: -0.04em;
		line-height: 1.1;
	}
	.round {
		min-height: 1.3em;
		font-size: 13px;
		color: var(--muted);
	}

	.more {
		display: flex;
		justify-content: center;
		gap: 6px;
		margin-bottom: -6px;
	}
	.more .btn {
		min-width: 52px;
		height: 32px;
		padding: 0 12px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--bg), var(--text) 5%);
		font-variant-numeric: tabular-nums;
	}
	.more .btn:hover {
		background: color-mix(in srgb, var(--bg), var(--text) 9%);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 8px;
	}
	.big {
		min-width: 140px;
	}
	.hint {
		margin: -4px 0 0;
		font-size: 12.5px;
		color: var(--muted);
		text-align: center;
	}

	/* segmented control (as in the add sheet) */
	.seg {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin: 0;
		padding: 3px;
		border: 1px solid var(--line);
		border-radius: 9px;
		background: var(--bg);
	}
	.seg:disabled {
		opacity: 0.5;
	}
	.seg label {
		flex: 1 1 auto;
	}
	.seg input,
	.method input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.seg span {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 30px;
		padding: 0 12px;
		border-radius: 6px;
		color: var(--muted);
		font-size: 13px;
		font-weight: 500;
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
	.method input:focus-visible + span {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	.show {
		width: min(100%, 300px);
	}

	.methods {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 8px;
	}
	.method span {
		display: flex;
		flex-direction: column;
		gap: 2px;
		height: 100%;
		box-sizing: border-box;
		padding: 10px 12px;
		border: 1px solid var(--line);
		border-radius: 9px;
		cursor: pointer;
		transition:
			border-color 0.15s ease-out,
			background-color 0.15s ease-out;
	}
	.method span:hover {
		background: var(--hover);
	}
	.method b {
		font-weight: 500;
		font-size: 14px;
	}
	.method small {
		color: var(--muted);
		font-size: 12.5px;
	}
	.method input:checked + span {
		border-color: var(--accent-text);
		background: var(--accent-wash);
	}
	.custom {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 12px;
		margin-top: 14px;
	}

	@media (prefers-reduced-motion: reduce) {
		.arc {
			transition: none;
		}
	}
</style>
