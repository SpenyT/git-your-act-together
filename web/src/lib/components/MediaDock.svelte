<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { prefs, savePrefs } from '#lib/state/timer-prefs.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { embedOf, ytCommand } from '#lib/media.js';
	import Icon from './Icon.svelte';

	// Study music (a pasted YouTube or Spotify link) and the song ringer. Both are the services' own
	// players, always visible and unmodified (YouTube's rules forbid hiding or covering them).
	// YouTube plays while a focus run is running and pauses otherwise; Spotify's embed can't be
	// driven, so it is just there to press play on.
	const SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation';
	const music = $derived(prefs.musicOpen ? embedOf(prefs.music) : null);
	const song = $derived(ui.ringing);

	let frame = $state<HTMLIFrameElement>();
	const playing = $derived(!!data.study.started_at && data.study.phase === 'focus' && !song);
	const sync = () => ytCommand(frame, playing ? 'playVideo' : 'pauseVideo');
	$effect(() => {
		if (music?.kind !== 'youtube') return;
		sync();
	});

	// The ringer song stops by itself after two minutes.
	$effect(() => {
		if (!song) return;
		const t = setTimeout(() => (ui.ringing = null), 120_000);
		return () => clearTimeout(t);
	});
</script>

{#if song}
	<div class="dock ringing" role="status">
		<div class="bar">
			<b>{m.timer_times_up()}</b>
			<button class="btn btn-primary" onclick={() => (ui.ringing = null)}>{m.timer_stop()}</button>
		</div>
		<iframe
			title={m.timer_ringer()}
			src={song}
			width="356"
			height="200"
			allow="autoplay"
			sandbox={SANDBOX}
			referrerpolicy="strict-origin-when-cross-origin"
		></iframe>
	</div>
{:else if music}
	<div class="dock">
		<div class="bar">
			<b>{m.timer_music()}</b>
			<button class="btn btn-ghost icon-btn" aria-label={m.timer_music_close()} onclick={() => savePrefs({ musicOpen: false })}><Icon name="x" size={16} /></button>
		</div>
		<iframe
			bind:this={frame}
			title={m.timer_music()}
			src={music.src}
			width="356"
			height={music.kind === 'youtube' ? 200 : 152}
			allow={music.kind === 'youtube' ? 'autoplay' : 'autoplay; encrypted-media'}
			sandbox={SANDBOX}
			referrerpolicy="strict-origin-when-cross-origin"
			onload={() => {
				sync();
				setTimeout(sync, 800); // the player isn't listening the instant it loads
			}}
		></iframe>
	</div>
{/if}

<style>
	.dock {
		position: fixed;
		right: 12px;
		bottom: calc(76px + env(safe-area-inset-bottom));
		z-index: 40; /* above the toasts and the focus overlay */
		width: min(356px, calc(100vw - 24px));
		overflow: hidden;
		border: 1px solid var(--line-strong);
		border-radius: 12px;
		background: var(--surface);
		box-shadow: 0 8px 28px rgb(0 0 0 / 0.35);
	}
	.bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 4px 6px 4px 12px;
		font-size: 13px;
	}
	iframe {
		display: block;
		width: 100%;
		border: 0;
	}
	@media (min-width: 900px) {
		.dock {
			bottom: 16px;
			right: 16px;
		}
	}
</style>
