<script lang="ts">
	import { supabase } from '#lib/supabase.js';

	let email = $state('');
	let status = $state<'idle' | 'sending' | 'sent' | 'error'>('idle');
	let message = $state('');

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		status = 'sending';
		const { error } = await supabase.auth.signInWithOtp({
			email,
			options: { emailRedirectTo: location.origin }
		});
		status = error ? 'error' : 'sent';
		message = error?.message ?? '';
	}
</script>

<main class="mx-auto max-w-sm p-6">
	<h1 class="text-2xl font-semibold">Sign in</h1>
	{#if status === 'sent'}
		<p class="mt-4" role="status">Check {email} for your sign-in link.</p>
	{:else}
		<form onsubmit={submit} class="mt-4 space-y-3">
			<label class="block text-sm" for="email">Email</label>
			<input
				id="email"
				type="email"
				required
				autocomplete="email"
				bind:value={email}
				class="w-full rounded border border-gray-300 px-3 py-2"
			/>
			<button
				disabled={status === 'sending'}
				class="w-full rounded bg-black px-3 py-2 text-white disabled:opacity-50"
			>
				{status === 'sending' ? 'Sending…' : 'Email me a link'}
			</button>
			{#if status === 'error'}<p class="text-sm text-red-700" role="alert">{message}</p>{/if}
		</form>
	{/if}
</main>
