<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { supabase } from '#lib/supabase.js';
	import { getLocale } from '#lib/i18n.js';
	import LanguagePicker from '#lib/components/LanguagePicker.svelte';

	let email = $state('');
	let status = $state<'idle' | 'sending' | 'sent' | 'error'>('idle');
	let message = $state('');

	let google = $state<'idle' | 'going' | 'error'>('idle');

	// With a client ID, Google's own button signs in on this page, so Google's popup names
	// gityouracttogether.com instead of the Supabase project URL that the redirect flow shows.
	const clientId: string | undefined = import.meta.env.VITE_GOOGLE_CLIENT_ID;

	// With a site key, Cloudflare Turnstile checks for a person before Supabase sends a sign-in
	// email or accepts a Google token, so no one can script mail to strangers. It stays invisible
	// unless Cloudflare wants a challenge. Supabase checks the token (Auth → Bot protection).
	const siteKey: string | undefined = import.meta.env.VITE_TURNSTILE_SITE_KEY;
	let captcha = $state<string | undefined>();
	let resetCaptcha = () => {};
	const notHuman = m.login_not_human();
	/** The captcha token for one sign-in attempt (each works once), or null if it isn't ready. */
	function takeCaptcha(): { captchaToken?: string } | null {
		if (!siteKey) return {};
		if (!captcha) return null;
		const captchaToken = captcha;
		captcha = undefined;
		resetCaptcha();
		return { captchaToken };
	}

	function turnstile(node: HTMLElement) {
		const script = document.createElement('script');
		script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
		script.onload = () => {
			// @ts-expect-error: loaded by the script above, no types installed
			const ts = window.turnstile;
			const id = ts.render(node, {
				sitekey: siteKey,
				appearance: 'interaction-only',
				callback: (t: string) => (captcha = t),
				'expired-callback': () => (captcha = undefined)
			});
			resetCaptcha = () => ts.reset(id);
		};
		document.head.append(script);
		return { destroy: () => script.remove() };
	}

	function googleButton(node: HTMLElement) {
		const nonce = crypto.randomUUID(); // Supabase gets it raw; Google gets its SHA-256
		const script = document.createElement('script');
		script.src = 'https://accounts.google.com/gsi/client';
		script.onerror = () => {
			google = 'error';
			message = m.login_google_unreachable();
		};
		script.onload = async () => {
			const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce));
			const hashed = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
			// @ts-expect-error: loaded by the script above, no types installed
			const gis = window.google.accounts.id;
			gis.initialize({
				client_id: clientId,
				nonce: hashed,
				callback: async ({ credential }: { credential: string }) => {
					const check = takeCaptcha();
					if (!check) {
						google = 'error';
						message = notHuman;
						return;
					}
					google = 'going';
					const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: credential, nonce, options: check });
					if (error) {
						google = 'error';
						message = error.message;
					} else goto('/');
				}
			});
			gis.renderButton(node, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', width: node.clientWidth, locale: getLocale() });
		};
		document.head.append(script);
		return { destroy: () => script.remove() };
	}

	// Fallback without a client ID (local dev, e2e): Supabase's redirect flow, which comes back
	// here with a session in the URL that the (app) guard picks up like a magic link.
	async function withGoogle() {
		google = 'going';
		const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } });
		if (error) {
			google = 'error';
			message = error.message;
		}
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		const check = takeCaptcha();
		if (!check) {
			status = 'error';
			message = m.login_not_sent({ reason: notHuman });
			return;
		}
		status = 'sending';
		const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin, ...check } });
		status = error ? 'error' : 'sent';
		message = error?.message ?? '';
	}
</script>

<svelte:head>
	<title>{m.login_title()}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="login">
	<div class="panel">
		<a class="home" href="/welcome" aria-label={m.common_app_name()}
			><svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="7" /><path d="M6.5 12.5l3.5 3.5 7.5-8" /></svg></a
		>
		{#if status === 'sent'}
			<h1>{m.login_check_email()}</h1>
			<p class="lede" role="status">{m.login_sent({ email })}</p>
			<button class="btn btn-ghost" onclick={() => (status = 'idle')}>{m.login_other_email()}</button>
		{:else}
			<h1>{m.common_app_name()}</h1>
			<p class="lede">{m.common_tagline()}</p>
			{#if page.url.searchParams.has('deleted')}<p class="gone" role="status">{m.login_deleted()}</p>{/if}
			{#if clientId}
				<div class="gis" use:googleButton></div>
			{:else}
				<button class="btn google" onclick={withGoogle} disabled={google === 'going'}>
					<svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18">
						<path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
						<path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
						<path fill="#FBBC05" d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.1V7.06H2.18A11 11 0 0 0 1 12c0 1.78.43 3.45 1.18 4.94l3.66-2.84z" />
						<path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
					</svg>
					{google === 'going' ? m.login_google_opening() : m.login_google()}
				</button>
			{/if}
			{#if google === 'error'}<p class="err" role="alert">{m.login_google_unavailable({ reason: message })}</p>{/if}
			<p class="or" aria-hidden="true"><span>{m.login_or_email()}</span></p>
			<form onsubmit={submit}>
				<label class="label" for="email">{m.login_email()}</label>
				<input id="email" class="input" type="email" required autocomplete="email" bind:value={email} placeholder={m.login_email_placeholder()} />
				<button class="btn btn-primary go" disabled={status === 'sending'}>
					{status === 'sending' ? m.login_email_sending() : m.login_email_send()}
				</button>
				{#if status === 'error'}<p class="err" role="alert">{message}</p>{/if}
			</form>
			{#if siteKey}<div use:turnstile></div>{/if}
			<p class="fine">{m.login_no_password()}</p>
		{/if}
		<p class="fine"><a href="/privacy">{m.common_privacy_policy()}</a> · <a href="/terms">{m.common_terms()}</a></p>
		<div class="lang"><LanguagePicker compact /></div>
	</div>
</main>

<style>
	.login {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: 24px 16px;
		box-sizing: border-box;
		background: var(--bg);
	}
	.panel {
		width: 100%;
		max-width: 360px;
		animation: rise 0.7s var(--ease-out-expo) both;
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(10px);
		}
	}
	.home {
		display: flex;
		width: fit-content;
		border-radius: 9px;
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
	.lede {
		margin: 0 0 24px;
		color: var(--muted);
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.go {
		margin-top: 6px;
		height: 40px;
	}
	.google {
		width: 100%;
		height: 40px;
		gap: 10px;
	}
	.gis {
		min-height: 44px; /* Google's large button; holds the space while the script loads */
	}
	/* hairline divider with its label in the middle */
	.or {
		display: flex;
		align-items: center;
		gap: 12px;
		margin: 18px 0 14px;
		font-size: 12.5px;
		color: var(--faint);
	}
	.or::before,
	.or::after {
		content: '';
		flex: 1;
		border-top: 1px solid var(--line);
	}
	.err {
		margin: 4px 0 0;
		color: var(--danger);
		font-size: 13.5px;
	}
	.fine {
		margin: 18px 0 0;
		font-size: 12.5px;
		color: var(--faint);
	}
	.lang {
		margin: 10px 0 0 -10px;
	}
	.fine a {
		color: inherit;
	}
	.gone {
		margin: 0 0 16px;
		padding: 10px 12px;
		border-radius: 8px;
		background: var(--raised);
		font-size: 13.5px;
	}
</style>
