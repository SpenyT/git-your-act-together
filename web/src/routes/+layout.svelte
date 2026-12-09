<script lang="ts">
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import { syncDocumentLang } from '#lib/i18n.js';
	import { showProblemsInOurOwnWords } from '#lib/validity.js';
	import { navigating } from '$app/state';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	syncDocumentLang();
	$effect(showProblemsInOurOwnWords); // the browser's "fill out this field" bubble, in the app's language

	// The splash in app.html has done its job once the app is drawn: fade it out, then drop it.
	$effect(() => {
		const s = document.getElementById('splash');
		if (!s) return;
		const gone = () => s.remove();
		s.animate({ opacity: [1, 0] }, { duration: 150, fill: 'forwards' }).finished.then(gone, gone);
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<!-- a thin bar for navigations that take a moment (it stays invisible for the first 120 ms) -->
{#if navigating.to}<div class="nav-bar" aria-hidden="true"></div>{/if}

{@render children()}

<!-- The one tooltip every <Tooltip> on the page fills in. Imported, not bundled with this layout: its CSS would be a
     second stylesheet in the page's head, and the splash cannot paint until every one of those has arrived. -->
{#await import('#lib/components/TipHost.svelte') then { default: TipHost }}<TipHost />{/await}

<style>
	.nav-bar {
		position: fixed;
		inset: 0 0 auto;
		height: 2px;
		z-index: 90;
		background: var(--accent-fill);
		transform-origin: left;
		opacity: 0;
		animation:
			bar-show 0s 0.12s forwards,
			bar-grow 6s 0.12s cubic-bezier(0.1, 0.8, 0.2, 1) forwards;
	}
	@keyframes bar-show {
		to {
			opacity: 1;
		}
	}
	@keyframes bar-grow {
		from {
			transform: scaleX(0);
		}
		to {
			transform: scaleX(0.92);
		}
	}
</style>
