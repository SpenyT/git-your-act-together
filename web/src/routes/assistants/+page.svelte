<script lang="ts">
	import LegalDoc from '#lib/components/LegalDoc.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import en from './assistants.en.svelte';
	import fr from './assistants.fr.svelte';
</script>

<svelte:head>
	<title>{m.legal_assistants_title()}</title>
	<meta name="description" content={m.legal_assistants_description()} />
	<link rel="canonical" href="https://www.gityouracttogether.com/assistants" />
</svelte:head>

<LegalDoc docs={{ en, fr }} />
