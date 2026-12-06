<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { supabase } from '#lib/supabase.js';
	import { googleClientId as clientId, loadGis } from '#lib/gis.js';
	import { getLocale } from '#lib/i18n.js';
	import { theme } from '#lib/state/theme.svelte.js';
	import Icon from '#lib/components/Icon.svelte';
	import LanguagePicker from '#lib/components/LanguagePicker.svelte';

	let email = $state('');
	let status = $state<'idle' | 'sending' | 'sent' | 'error'>('idle');
	let message = $state('');
	// The browser's own "Fill in this field" bubble is unstyled and sits over the button, so the form checks the address itself.
	let emailError = $state('');
	let emailEl = $state<HTMLInputElement>();

	// idle → waiting (Google's popup is open) → going (signing in and loading your data) → the app.
	// 'opening' is the redirect fallback, which leaves the page. Either of the first two can fall back to idle.
	let google = $state<'idle' | 'opening' | 'waiting' | 'going' | 'error'>('idle');
	const busy = $derived(google === 'waiting' || google === 'going');

	// With a client ID, Google's own button signs in on this page, so Google's popup names
	// gityouracttogether.com instead of the Supabase project URL that the redirect flow shows.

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

	let gisEl = $state<HTMLElement>();
	let gisApi = $state.raw<{ renderButton: (node: HTMLElement, options: object) => void }>();

	// Clicking inside Google's button (an iframe) blurs this window, and the popup then takes focus;
	// when the popup closes the window gets focus back, a moment before Google hands us the sign-in.
	// Showing that wait, instead of an idle page, is what makes the hand-off feel continuous.
	let focusTimer: ReturnType<typeof setTimeout> | undefined;
	function onblur() {
		if (google === 'idle' && gisEl?.contains(document.activeElement)) google = 'waiting';
	}
	function onfocus() {
		if (google !== 'waiting') return;
		clearTimeout(focusTimer);
		// no sign-in followed: the popup was closed without choosing an account
		focusTimer = setTimeout(() => google === 'waiting' && (google = 'idle'), 4000);
	}

	// Google's button, in the app's theme (it can't be restyled, only themed), drawn again if the theme changes.
	$effect(() => {
		const [api, node] = [gisApi, gisEl];
		if (!api || !node) return;
		node.replaceChildren();
		api.renderButton(node, { theme: theme.current === 'dark' ? 'filled_black' : 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', logo_alignment: 'left', width: node.clientWidth, locale: getLocale() });
	});

	function googleButton(node: HTMLElement) {
		gisEl = node;
		const nonce = crypto.randomUUID(); // Supabase gets it raw; Google gets its SHA-256
		loadGis().then(async (accounts) => {
			const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce));
			const hashed = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
			const gis = accounts.id;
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
					clearTimeout(focusTimer);
					google = 'going';
					const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: credential, nonce, options: check });
					if (error) {
						google = 'error';
						message = error.message;
					} else goto('/');
				}
			});
			gisApi = gis;
		}, (e: Error) => {
			google = 'error';
			message = e.message;
		});
	}

	// Fallback without a client ID (local dev, e2e): Supabase's redirect flow, which comes back
	// here with a session in the URL that the (app) guard picks up like a magic link.
	async function withGoogle() {
		google = 'opening';
		const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } });
		if (error) {
			google = 'error';
			message = error.message;
		}
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!email.trim() || emailEl?.validity.typeMismatch) {
			emailError = email.trim() ? m.login_email_invalid() : m.login_email_required();
			emailEl?.focus();
			return;
		}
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

<svelte:window {onblur} {onfocus} />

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
			{#if page.url.searchParams.has('revoked')}<p class="gone" role="status">{m.login_revoked()}</p>{/if}
			<div class="stage">
			<div class="forms" class:hide={busy}>
			{#if clientId}
				<div class="gis" use:googleButton></div>
			{:else}
				<button class="btn google" onclick={withGoogle} disabled={google === 'opening'}>
					<svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18">
						<path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
						<path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
						<path fill="#FBBC05" d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.1V7.06H2.18A11 11 0 0 0 1 12c0 1.78.43 3.45 1.18 4.94l3.66-2.84z" />
						<path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
					</svg>
					{google === 'opening' ? m.login_google_opening() : m.login_google()}
				</button>
			{/if}
			{#if google === 'error'}<p class="err" role="alert">{m.login_google_unavailable({ reason: message })}</p>{/if}
			<p class="or" aria-hidden="true"><span>{m.login_or_email()}</span></p>
			<form onsubmit={submit} novalidate>
				<label class="label" for="email">{m.login_email()}</label>
				<input
					id="email"
					class="input"
					type="email"
					required
					autocomplete="email"
					bind:this={emailEl}
					bind:value={email}
					oninput={() => (emailError = '')}
					aria-invalid={emailError ? 'true' : undefined}
					aria-describedby={emailError ? 'email-err' : undefined}
					placeholder={m.login_email_placeholder()}
				/>
				{#if emailError}<p id="email-err" class="field-err" role="alert"><Icon name="alert" size={14} />{emailError}</p>{/if}
				<button class="btn btn-primary go" disabled={status === 'sending'}>
					{status === 'sending' ? m.login_email_sending() : m.login_email_send()}
				</button>
				{#if status === 'error'}<p class="err" role="alert">{message}</p>{/if}
			</form>
			{#if siteKey}<div use:turnstile></div>{/if}
			<p class="fine">{m.login_no_password()}</p>
			</div>
			{#if busy}
				<div class="busy" role="status">
					<i class="spin" aria-hidden="true"></i>
					<p>{google === 'going' ? m.login_signing_in() : m.login_google_waiting()}</p>
					{#if google === 'waiting'}<button class="btn btn-ghost" onclick={() => (google = 'idle')}>{m.common_cancel()}</button>{/if}
				</div>
			{/if}
			</div>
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
		height: 40px; /* exactly Google's large button, so nothing below it moves when it loads */
		/* Google's iframe paints an opaque white box unless its colour scheme matches the page around
		   it; saying "light" here makes it transparent, so only the (themed) button shows */
		color-scheme: light;
	}
	/* the sign-in covers the form while Google's popup is open and while we sign in; the form (and
	   Google's button, which has to hear back from the popup) stays in the page, just hidden */
	.stage {
		position: relative;
	}
	.forms.hide {
		visibility: hidden;
	}
	.busy {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 14px;
		/* the wait is a card the size of the form it replaces, so nothing jumps */
		border: 1px solid var(--line-strong);
		border-radius: 12px;
		background: var(--surface);
		color: var(--muted);
		text-align: center;
		animation: fade 0.3s ease-out both;
	}
	.busy p {
		margin: 0;
	}
	.spin {
		width: 26px;
		height: 26px;
		border-radius: 50%;
		border: 3px solid var(--line-strong);
		border-top-color: var(--accent);
		animation: spin 0.8s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	@keyframes fade {
		from {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.spin,
		.busy {
			animation: none;
		}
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
	/* the address is wrong: the field turns red and the reason sits right under it, above the button */
	.input[aria-invalid='true'],
	.input[aria-invalid='true']:hover {
		border-color: var(--danger);
	}
	.input[aria-invalid='true']:focus-visible {
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--danger) 22%, transparent);
	}
	.field-err {
		display: flex;
		align-items: flex-start;
		gap: 6px;
		margin: 0;
		color: var(--danger);
		font-size: 13px;
		line-height: 1.4;
		animation: err-in 0.18s var(--ease-out-expo) both;
	}
	.field-err :global(svg) {
		flex: none;
		margin-top: 2px;
	}
	@keyframes err-in {
		from {
			opacity: 0;
			transform: translateY(-3px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.field-err {
			animation: none;
		}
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
