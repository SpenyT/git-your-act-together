<script lang="ts">
	// Shared shell for long-form legal pages. Each document is a whole component per language
	// (e.g. privacy.en.svelte, privacy.fr.svelte), so it can be read and reviewed as one text.
	// A language without its own version falls back to English.
	import { onMount, type Component } from 'svelte';
	import { getLocale, type Locale } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import LanguagePicker from './LanguagePicker.svelte';

	let { docs }: { docs: Partial<Record<Locale, Component>> & { en: Component } } = $props();
	// The page is prerendered in English, so load with that to match the HTML, then switch to
	// the visitor's language once the browser has taken over.
	let loaded = $state(false);
	onMount(() => (loaded = true));
	const Doc = $derived((loaded && docs[getLocale()]) || docs.en);
</script>

<main class="doc">
	<div class="top">
		<a class="back" href="/">← {m.common_app_name()}</a>
		<LanguagePicker compact />
	</div>
	<Doc />
</main>

<style>
	.doc {
		max-width: 680px;
		margin: 0 auto;
		padding: 32px 20px 64px;
		line-height: 1.6;
	}
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.back {
		color: var(--muted);
		font-size: 13.5px;
		text-decoration: none;
	}
	.back:hover {
		color: var(--text);
	}
	.doc :global(h1) {
		margin: 20px 0 4px;
		font-size: 28px;
		font-weight: 600;
		letter-spacing: -0.025em;
	}
	.doc :global(.meta) {
		margin: 0 0 24px;
		color: var(--muted);
		font-size: 13.5px;
	}
	.doc :global(h2) {
		margin: 32px 0 8px;
		font-size: 17px;
		font-weight: 600;
	}
	.doc :global(p),
	.doc :global(li) {
		color: var(--text);
		max-width: 68ch;
	}
	.doc :global(ul),
	.doc :global(ol) {
		padding-left: 20px;
	}
	.doc :global(code) {
		padding: 1px 6px;
		border-radius: 6px;
		background: var(--raised);
		font-size: 0.92em;
		overflow-wrap: anywhere;
	}
	.doc :global(li + li) {
		margin-top: 6px;
	}
	.doc :global(a) {
		color: var(--accent-text);
	}
</style>
