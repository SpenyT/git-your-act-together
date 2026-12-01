<script lang="ts">
	import LegalDoc from '#lib/components/LegalDoc.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import en from './privacy.en.svelte';
	import fr from './privacy.fr.svelte';
</script>

<svelte:head>
	<title>{m.legal_privacy_title()}</title>
	<meta name="description" content={m.legal_privacy_description()} />
	<link rel="canonical" href="https://www.gityouracttogether.com/privacy" />
</svelte:head>

<LegalDoc docs={{ en, fr }} />
