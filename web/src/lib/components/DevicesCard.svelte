<script lang="ts">
	// Settings → Devices: every browser signed in to this account, with a way to cut one off or all of them.
	import { goto } from '$app/navigation';
	import { getLocale } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { vault } from '#lib/state/vault.svelte.js';

	let err = $state('');
	let busy = $state(false);

	async function run(fn: () => Promise<void>) {
		busy = true;
		err = '';
		try {
			await fn();
		} catch {
			err = m.set_devices_failed();
		} finally {
			busy = false;
		}
	}

	$effect(() => {
		void run(() => vault.loadDevices());
	});

	const seen = (iso: string) => new Date(iso).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' });

	const revoke = (id: string, label: string) => confirm(m.set_devices_revoke_confirm({ label })) && run(() => vault.revokeDevice(id));

	async function everywhere() {
		if (!confirm(m.set_devices_all_confirm())) return;
		await run(() => data.signOutEverywhere());
		if (!err) goto('/login');
	}
</script>

<p class="help">{m.set_devices_help()}</p>
<ul class="list">
	{#each vault.devices as d (d.id)}
		<li>
			<span class="v">{d.label} <small>{m.set_devices_seen({ when: seen(d.last_seen_at) })}</small></span>
			{#if d.id === vault.deviceId}
				<span class="this">{m.set_devices_this()}</span>
			{:else}
				<button class="btn btn-ghost" disabled={busy} onclick={() => revoke(d.id, d.label)}>{m.set_devices_revoke()}</button>
			{/if}
		</li>
	{/each}
</ul>
{#if err}<p class="err" role="alert">{err}</p>{/if}
<div class="actions">
	<button class="btn btn-danger" disabled={busy} onclick={everywhere}>{m.set_devices_all()}</button>
</div>

<style>
	.help {
		margin: -6px 0 14px;
		color: var(--muted);
		max-width: 62ch;
	}
	.list {
		list-style: none;
		margin: 0 0 14px;
		padding: 0;
	}
	.list li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 12px;
		align-items: center;
		padding: 12px 0;
		border-top: 1px solid var(--line);
	}
	.v {
		font-weight: 500;
		overflow-wrap: anywhere;
	}
	.v small {
		display: block;
		font-size: 12.5px;
		font-weight: 400;
		color: var(--muted);
	}
	.this {
		padding: 3px 10px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--ok) 13%, transparent);
		color: var(--ok);
		font-size: 12.5px;
		font-weight: 600;
	}
	.actions {
		padding-top: 14px;
		border-top: 1px solid var(--line);
	}
	.err {
		margin: 10px 0;
		color: var(--danger);
		font-size: 13.5px;
	}
	.btn-danger {
		color: var(--danger);
		border-color: color-mix(in srgb, var(--danger) 40%, var(--line));
	}
	.btn-danger:hover:not(:disabled) {
		background: var(--danger-wash);
	}
</style>
