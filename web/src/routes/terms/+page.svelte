<script lang="ts">
	import LegalDoc from '#lib/components/LegalDoc.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import en from './terms.en.svelte';
	import fr from './terms.fr.svelte';
</script>

<svelte:head>
	<title>{m.legal_terms_title()}</title>
	<meta name="description" content={m.legal_terms_description()} />
	<link rel="canonical" href="https://www.gityouracttogether.com/terms" />
</svelte:head>

<LegalDoc docs={{ en, fr }} />
