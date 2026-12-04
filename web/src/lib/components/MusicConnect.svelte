<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { PROVIDERS, MusicError, type Collection, type MusicProvider } from '#lib/music/index.js';
	import { prefs, setLinked } from '#lib/state/timer-prefs.svelte.js';

	// Connect a music service and pick study music from its library. One block per available
	// provider (see lib/music), so a new service shows up here without touching this file.
	let { current, onpick }: { current: string; onpick: (link: string) => void } = $props();

	const providers = PROVIDERS.filter((p) => p.available);
	let busy = $state('');
	let err = $state('');
	let lists = $state<Record<string, Collection[]>>({});

	// the connect popup must open straight from the click, so the service's script loads ahead of it
	$effect(() => {
		for (const p of providers) void p.prepare().catch(() => undefined);
	});

	const message = (e: unknown) => (e instanceof MusicError ? e.message : m.music_failed());

	async function show(p: MusicProvider) {
		busy = p.id;
		err = '';
		try {
			lists[p.id] = await p.collections();
			setLinked(p.id, true);
		} catch (e) {
			err = message(e);
		} finally {
			busy = '';
			void p.prepare().catch(() => undefined);
		}
	}
	// Connecting and listing share one click: the popup is the first thing the click does.
	const connect = (p: MusicProvider) => show(p);
	async function disconnect(p: MusicProvider) {
		await p.disconnect().catch(() => undefined);
		setLinked(p.id, false);
		delete lists[p.id];
	}
</script>

{#each providers as p (p.id)}
	{@const linked = prefs.linked.includes(p.id)}
	<div class="conn">
		<div class="row">
			{#if !linked}
				<button class="btn" disabled={!!busy} onclick={() => connect(p)}>{busy === p.id ? m.music_connecting() : m.music_connect({ name: p.name })}</button>
			{:else}
				<button class="btn" disabled={!!busy} onclick={() => show(p)}>{busy === p.id ? m.music_loading_lists() : m.music_pick({ name: p.name })}</button>
				<button class="btn btn-ghost" disabled={!!busy} onclick={() => disconnect(p)}>{m.music_disconnect({ name: p.name })}</button>
			{/if}
		</div>
		{#if lists[p.id]}
			{#if lists[p.id].length}
				<fieldset class="picks">
					<legend class="sr-only">{m.music_playlists()}</legend>
					{#each lists[p.id] as c (c.id)}
						<label class="pick">
							<input type="radio" name="playlist-{p.id}" checked={current === c.link} onchange={() => onpick(c.link)} />
							<span>
								{#if c.image}<img src={c.image} alt="" width="48" height="36" loading="lazy" referrerpolicy="no-referrer" />{:else}<i class="ph"></i>{/if}
								<b>{c.title}</b>
								{#if c.detail}<small>{c.detail}</small>{/if}
							</span>
						</label>
					{/each}
				</fieldset>
			{:else}
				<p class="help sm">{m.music_none()}</p>
			{/if}
		{/if}
		{#if !linked}<p class="help sm">{m.music_help()}</p>{/if}
	</div>
{/each}
{#if err}<p class="err" role="alert">{err}</p>{/if}

<style>
	.conn {
		margin-bottom: 8px;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-bottom: 8px;
	}
	.picks {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
		gap: 8px;
		margin: 0 0 8px;
		padding: 0;
		border: 0;
	}
	.pick input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.pick span {
		display: grid;
		grid-template-columns: 48px 1fr;
		grid-template-rows: auto auto;
		column-gap: 10px;
		align-items: center;
		padding: 8px;
		border: 1px solid var(--line);
		border-radius: 9px;
		cursor: pointer;
		transition:
			border-color 0.15s ease-out,
			background-color 0.15s ease-out;
	}
	.pick span:hover {
		background: var(--hover);
	}
	.pick input:checked + span {
		border-color: var(--accent-text);
		background: var(--accent-wash);
	}
	.pick input:focus-visible + span {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	.pick img,
	.ph {
		grid-row: 1 / 3;
		width: 48px;
		height: 36px;
		border-radius: 5px;
		object-fit: cover;
		background: var(--raised);
	}
	.pick b {
		font-weight: 500;
		font-size: 13.5px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pick small {
		color: var(--muted);
		font-size: 12px;
	}
	.help {
		margin: 4px 0 0;
		color: var(--muted);
	}
	.sm {
		font-size: 12.5px;
	}
	.err {
		margin: 0 0 8px;
		color: var(--danger);
		font-size: 13px;
	}
</style>
