<script lang="ts">
	// Language switcher. Choosing a language saves it and reloads the page in that language.
	import { getLocale, locales, nativeName, setLocale, type Locale } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';

	let { compact = false }: { compact?: boolean } = $props();
</script>

<label class="pick" class:compact>
	<span class="sr">{m.common_language()}</span>
	<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" /></svg>
	<select value={getLocale()} onchange={(e) => setLocale(e.currentTarget.value as Locale)}>
		{#each locales as l (l)}
			<option value={l} lang={l}>{nativeName(l)}</option>
		{/each}
	</select>
</label>

<style>
	.pick {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 34px;
		padding: 0 8px 0 10px;
		border: 1px solid var(--line-strong);
		border-radius: 8px;
		color: var(--muted);
		font-size: 13.5px;
	}
	.pick:hover {
		color: var(--text);
	}
	.pick:focus-within {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	.compact {
		border-color: transparent;
	}
	svg {
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.7;
	}
	select {
		appearance: none;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		padding-right: 4px;
		cursor: pointer;
	}
	select:focus {
		outline: none;
	}
	option {
		color: var(--text);
		background: var(--surface);
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
