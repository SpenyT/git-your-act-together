<script lang="ts">
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import { syncDocumentLang } from '#lib/i18n.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	syncDocumentLang();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}
