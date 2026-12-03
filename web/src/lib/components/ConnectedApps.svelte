<script lang="ts">
	// Settings → assistants (Claude and others) the user has connected through OAuth. Disconnecting
	// deletes the connection, and with it any copy of the user's key: the assistant stops working
	// at once, even before its access token would have expired.
	import { onMount } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { dayMonth, localDate } from '#lib/date.js';
	import { supabase } from '#lib/supabase.js';

	type Grant = { client_id: string; client_name: string | null; created_at: string; encrypted: boolean };
	let grants = $state<Grant[]>([]);
	let busy = $state('');
	let err = $state('');
	let copied = $state(false);

	/** Where an assistant is pointed to connect. */
	const address = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/mcp`;

	async function load() {
		const { data } = await supabase.from('mcp_grants').select('client_id, client_name, created_at, sealed_key').order('created_at');
		grants = (data ?? []).map(({ sealed_key, ...g }) => ({ ...g, encrypted: !!sealed_key }));
	}
	onMount(load);

	async function disconnect(g: Grant) {
		busy = g.client_id;
		err = '';
		// the row goes first: that is what cuts the assistant off, and what deletes the key copy
		const gone = await supabase.from('mcp_grants').delete().eq('client_id', g.client_id);
		if (gone.error) {
			err = m.set_apps_failed();
		} else {
			grants = grants.filter((x) => x.client_id !== g.client_id);
			// then end its login, so it can't sign in again without asking (best effort: it is already cut off)
			await supabase.auth.oauth.revokeGrant({ clientId: g.client_id }).catch(() => undefined);
		}
		busy = '';
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(address);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			/* no clipboard access: the address is selectable on screen */
		}
	}
</script>

<p class="help">{m.set_apps_help()}</p>
<div class="address">
	<code>{address}</code>
	<button class="btn btn-ghost" onclick={copy}>{copied ? m.set_apps_copied() : m.set_apps_copy()}</button>
</div>

{#if err}<p class="err" role="alert">{err}</p>{/if}
{#if grants.length}
	<ul class="list">
		{#each grants as g (g.client_id)}
			<li>
				<span class="v">
					<span class="cname">{g.client_name || g.client_id}</span>
					<span class="meta">{m.set_apps_since({ date: dayMonth(localDate(g.created_at)) })}{g.encrypted ? ` · ${m.set_apps_encrypted()}` : ''}</span>
				</span>
				<button class="btn btn-ghost" disabled={busy === g.client_id} onclick={() => disconnect(g)}>
					{busy === g.client_id ? m.set_apps_disconnecting() : m.set_apps_disconnect()}
				</button>
			</li>
		{/each}
	</ul>
{:else}
	<p class="help small">{m.set_apps_none()}</p>
{/if}

<style>
	.help {
		margin: -6px 0 14px;
		color: var(--muted);
		max-width: 62ch;
	}
	.help.small {
		margin: 12px 0 0;
		font-size: 12.5px;
	}
	.address {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}
	code {
		flex: 1 1 260px;
		min-width: 0;
		padding: 9px 12px;
		border: 1px solid var(--line);
		border-radius: 8px;
		font-size: 13px;
		overflow-wrap: anywhere;
		user-select: all;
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
		grid-template-columns: 1fr auto;
		gap: 12px;
		align-items: center;
		min-height: 46px;
		border-top: 1px solid var(--line);
	}
	.v {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.cname {
		overflow-wrap: anywhere;
	}
	.meta {
		font-size: 12.5px;
		color: var(--muted);
	}
</style>
