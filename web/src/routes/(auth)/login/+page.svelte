<script lang="ts">
	import { supabase } from '#lib/supabase.js';

	let email = $state('');
	let status = $state<'idle' | 'sending' | 'sent' | 'error'>('idle');
	let message = $state('');

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		status = 'sending';
		const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin } });
		status = error ? 'error' : 'sent';
		message = error?.message ?? '';
	}
</script>

<svelte:head><title>Sign in · Git your act together</title></svelte:head>

<main class="login">
	<div class="panel">
		<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="7" /><path d="M6.5 12.5l3.5 3.5 7.5-8" /></svg>
		{#if status === 'sent'}
			<h1>Check your email</h1>
			<p class="lede" role="status">We sent a sign-in link to <b>{email}</b>. Open it on this device.</p>
			<button class="btn btn-ghost" onclick={() => (status = 'idle')}>Use a different email</button>
		{:else}
			<h1>Git your act together</h1>
			<p class="lede">Your deadlines in. A plan for every day out.</p>
			<form onsubmit={submit}>
				<label class="label" for="email">Email</label>
				<input id="email" class="input" type="email" required autocomplete="email" bind:value={email} placeholder="you@university.ca" />
				<button class="btn btn-primary go" disabled={status === 'sending'}>
					{status === 'sending' ? 'Sending link…' : 'Continue with email'}
				</button>
				{#if status === 'error'}<p class="err" role="alert">{message}</p>{/if}
			</form>
			<p class="fine">No password. We email you a one-time sign-in link.</p>
		{/if}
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
</style>
