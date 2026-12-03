<script lang="ts">
	// Where an assistant (Claude, ChatGPT, ...) asks to connect to the signed-in account.
	// Supabase Auth is the OAuth server: it sends the user here with ?authorization_id=…, and
	// approving or denying hands them back to the assistant (the browser is redirected).
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { supabase } from '#lib/supabase.js';
	import { rememberConsent } from '#lib/oauth-return.js';
	import LanguagePicker from '#lib/components/LanguagePicker.svelte';

	type Request = { id: string; clientId: string; client: string; host: string; email: string };
	let status = $state<'loading' | 'ask' | 'working' | 'invalid' | 'denied' | 'error'>('loading');
	let request = $state<Request>();
	let reason = $state('');

	onMount(async () => {
		const id = page.url.searchParams.get('authorization_id');
		if (!id) return void (status = 'invalid');
		const {
			data: { session }
		} = await supabase.auth.getSession();
		if (!session) {
			// sign in first; the (app) guard brings the user back here
			rememberConsent(page.url.pathname + page.url.search);
			return void (await goto('/login'));
		}
		const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
		if (error || !data) return void (status = 'invalid');
		if ('redirect_url' in data) {
			location.href = data.redirect_url; // already allowed before
			return;
		}
		// The host shown is where the approval is sent (the redirect address), not the client's
		// own website: anyone can register a client under any name.
		let host = '';
		try {
			host = new URL(data.redirect_uri).host;
		} catch {
			/* a custom-scheme address (a desktop app) has no host: only the name shows */
		}
		request = { id, clientId: data.client.id, client: data.client.name || host, host, email: data.user.email };
		status = 'ask';
	});

	function fail(message: string) {
		reason = message;
		status = 'error';
	}

	async function allow() {
		if (!request) return;
		status = 'working';
		// Remember the connection and the zone "today" is worked out in (what the assistant sees).
		const grant = await supabase.from('mcp_grants').upsert(
			{ client_id: request.clientId, client_name: request.client.slice(0, 200), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
			{ onConflict: 'user_id,client_id' }
		);
		if (grant.error) return fail(grant.error.message);
		const { error } = await supabase.auth.oauth.approveAuthorization(request.id); // redirects the browser
		if (error) fail(error.message);
	}

	async function deny() {
		if (!request) return;
		status = 'working';
		const { error } = await supabase.auth.oauth.denyAuthorization(request.id);
		if (error) fail(error.message);
		else status = 'denied';
	}
</script>

<svelte:head><title>{m.oauth_title()}</title></svelte:head>

<main class="consent">
	<div class="panel">
		<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="7" /><path d="M6.5 12.5l3.5 3.5 7.5-8" /></svg>
		{#if status === 'loading'}
			<p class="lede" role="status">{m.oauth_loading()}</p>
		{:else if status === 'invalid'}
			<p class="err" role="alert">{m.oauth_invalid()}</p>
		{:else if status === 'denied'}
			<p class="lede" role="status">{m.oauth_denied()}</p>
		{:else if status === 'error'}
			<p class="err" role="alert">{m.oauth_failed({ reason })}</p>
		{:else if request}
			<h1>{m.oauth_heading({ client: request.client })}</h1>
			<p class="lede">{request.host ? m.oauth_lede({ client: request.client, host: request.host }) : m.oauth_signed_in_as({ email: request.email })}</p>
			<h2>{m.oauth_can_title()}</h2>
			<ul>
				<li>{m.oauth_can_read()}</li>
				<li>{m.oauth_can_plan()}</li>
				<li>{m.oauth_can_write()}</li>
			</ul>
			<p class="fine">{m.oauth_note()}</p>
			<div class="actions">
				<button class="btn btn-ghost" onclick={deny} disabled={status === 'working'}>{m.oauth_deny()}</button>
				<button class="btn btn-primary" onclick={allow} disabled={status === 'working'}>{status === 'working' ? m.oauth_working() : m.oauth_allow()}</button>
			</div>
			{#if request.host}<p class="fine">{m.oauth_signed_in_as({ email: request.email })}</p>{/if}
		{/if}
		<div class="lang"><LanguagePicker compact /></div>
	</div>
</main>

<style>
	.consent {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: 24px 16px;
		box-sizing: border-box;
		background: var(--bg);
	}
	.panel {
		width: 100%;
		max-width: 400px;
	}
	.mark {
		width: 36px;
		height: 36px;
	}
	.mark rect {
		fill: var(--accent);
	}
	.mark path {
		fill: none;
		stroke: var(--on-accent);
		stroke-width: 2.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	h1 {
		margin: 20px 0 6px;
		font-size: 22px;
		font-weight: 600;
		letter-spacing: -0.025em;
	}
	h2 {
		margin: 20px 0 8px;
		font-size: 14px;
		font-weight: 600;
	}
	.lede {
		margin: 0 0 8px;
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	ul {
		list-style: disc;
		margin: 0 0 16px;
		padding-left: 20px;
	}
	li {
		margin: 4px 0;
	}
	.actions {
		display: flex;
		gap: 8px;
		justify-content: flex-end;
		margin: 20px 0 12px;
	}
	.fine {
		margin: 8px 0;
		font-size: 13px;
		color: var(--muted);
	}
	.err {
		margin: 20px 0;
		color: var(--danger);
	}
	.lang {
		margin-top: 24px;
	}
</style>
