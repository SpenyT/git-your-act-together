<script lang="ts">
	// Settings → assistants (Claude and others) the user has connected through OAuth. Disconnecting
	// deletes the connection, and with it any copy of the user's key: the assistant stops working
	// at once, even before its access token would have expired.
	import { onMount } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { dayMonth, localDate } from '#lib/date.js';
	import { supabase } from '#lib/supabase.js';
	import Icon from './Icon.svelte';

	type Grant = { client_id: string; client_name: string | null; created_at: string; encrypted: boolean };
	let grants = $state<Grant[]>([]);
	let busy = $state('');
	let err = $state('');
	let copied = $state(false);

	/** Where an assistant is pointed to connect: the site's own address in production, the function's elsewhere. */
	const address = /^(www\.)?gityouracttogether\.com$/.test(location.hostname)
		? 'https://gityouracttogether.com/mcp'
		: `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/mcp`;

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

	const nameOf = (g: Grant) => g.client_name || g.client_id;
</script>

<p class="help">{m.set_apps_help()} <a href="/assistants">{m.set_apps_learn()}</a></p>
<div class="address">
	<code>{address}</code>
	<button class="btn copy" class:done={copied} onclick={copy} aria-label={m.set_apps_copy()}>
		<Icon name={copied ? 'check' : 'copy'} size={15} />{copied ? m.set_apps_copied() : ''}
	</button>
</div>

{#if err}<p class="err" role="alert">{err}</p>{/if}
{#if grants.length}
	<ul class="list">
		{#each grants as g (g.client_id)}
			<li>
				<span class="avatar" aria-hidden="true">{nameOf(g).charAt(0).toUpperCase()}</span>
				<span class="v">
					<span class="cname">{nameOf(g)}</span>
					<span class="meta">{m.set_apps_since({ date: dayMonth(localDate(g.created_at)) })}{g.encrypted ? ` · ${m.set_apps_encrypted()}` : ''}</span>
				</span>
				<button class="btn" disabled={busy === g.client_id} onclick={() => disconnect(g)}>
					{busy === g.client_id ? m.set_apps_disconnecting() : m.set_apps_disconnect()}
				</button>
			</li>
		{/each}
	</ul>
{:else}
	<p class="none">{m.set_apps_none()}</p>
{/if}

<style>
	.help {
		margin: -6px 0 14px;
		color: var(--muted);
		max-width: 62ch;
	}
	.help a {
		color: var(--accent-text);
	}
	.address {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 5px 5px 5px 14px;
		border: 1px solid var(--control-line);
		border-radius: 10px;
		background: var(--bg);
	}
	code {
		flex: 1;
		min-width: 0;
		font-size: 13px;
		overflow-wrap: anywhere;
		user-select: all;
	}
	.copy {
		flex: none;
		min-width: 34px;
		padding: 0 9px;
	}
	.copy.done {
		color: var(--ok);
	}
	.err {
		margin: 10px 0 0;
		color: var(--danger);
		font-size: 13.5px;
	}
	.none {
		margin: 14px 0 0;
		padding: 14px;
		border: 1px dashed var(--line-strong);
		border-radius: 10px;
		color: var(--muted);
		font-size: 13px;
		text-align: center;
	}
	.list {
		list-style: none;
		margin: 14px 0 0;
		padding: 0;
	}
	.list li {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 12px;
		align-items: center;
		padding: 12px 0;
		border-top: 1px solid var(--line);
	}
	.avatar {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border-radius: 50%;
		background: var(--raised);
		border: 1px solid var(--line);
		font-size: 14px;
		font-weight: 600;
		color: var(--muted);
	}
	.v {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.cname {
		font-weight: 500;
		overflow-wrap: anywhere;
	}
	.meta {
		font-size: 12.5px;
		color: var(--muted);
	}
</style>
