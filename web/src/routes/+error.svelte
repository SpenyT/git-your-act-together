<script lang="ts">
	// Every failure that SvelteKit catches lands here: a path that matches no page (404), a page that
	// crashes while drawing, and a load that throws (the planner or the data couldn't start, usually a
	// dropped connection). Only the status picks the wording; the error's own text is for the console.
	import { m } from '#lib/paraglide/messages.js';
	import { page } from '$app/state';

	const missing = $derived(page.status === 404);
	const title = $derived(missing ? m.err_notfound_title() : m.err_title());
</script>

<svelte:head>
	<title>{title} · {m.common_app_name()}</title>
	<!-- the host answers an unknown path with the app (200), so say outright that this isn't a page -->
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="err">
	<div class="panel">
		<a class="home" href="/" aria-label={m.common_app_name()}
			><svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="7" /><path d="M6.5 12.5l3.5 3.5 7.5-8" /></svg></a
		>
		<p class="code">{m.err_code({ status: page.status })}</p>
		<h1>{title}</h1>
		<p class="lede">{missing ? m.err_notfound_body() : m.err_body()}</p>
		<div class="actions">
			{#if !missing}
				<button class="btn btn-primary" onclick={() => location.reload()}>{m.err_reload()}</button>
			{/if}
			<a class="btn {missing ? 'btn-primary' : 'btn-ghost'}" href="/">{m.err_home()}</a>
		</div>
	</div>
</main>

<style>
	.err {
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
		animation: rise 0.7s var(--ease-out-expo) both;
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(10px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.panel {
			animation: none;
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
	.code {
		margin: 24px 0 0;
		color: var(--muted);
		font: 13px ui-monospace, monospace;
	}
	h1 {
		margin: 6px 0 8px;
		font-size: 22px;
		font-weight: 600;
		letter-spacing: -0.025em;
	}
	.lede {
		margin: 0 0 24px;
		color: var(--muted);
		line-height: 1.5;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
