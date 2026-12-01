<script lang="ts">
	// Language switcher: a button that opens a small native popover menu (top layer, so it is never
	// clipped by the account menu or a card). Choosing a language saves it and reloads the page.
	import { getLocale, locales, nativeName, setLocale, type Locale } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';

	let { compact = false }: { compact?: boolean } = $props();

	const uid = $props.id();
	let trigger = $state<HTMLButtonElement>();
	let list = $state<HTMLElement>();

	// Place the menu under the button (or above it when there is no room), inside the viewport.
	function place(e: ToggleEvent) {
		if (e.newState !== 'open' || !trigger || !list) return;
		const t = trigger.getBoundingClientRect();
		const h = list.offsetHeight;
		const w = Math.max(list.offsetWidth, t.width);
		const top = t.bottom + 6 + h > innerHeight - 8 ? Math.max(8, t.top - 6 - h) : t.bottom + 6;
		list.style.top = `${top}px`;
		list.style.left = `${Math.min(Math.max(8, t.left), innerWidth - w - 8)}px`;
		list.style.minWidth = `${t.width}px`;
		(list.querySelector<HTMLElement>('[aria-checked="true"]') ?? list.querySelector<HTMLElement>('button'))?.focus();
	}

	function key(e: KeyboardEvent) {
		const items = [...list!.querySelectorAll<HTMLElement>('button')];
		const i = items.indexOf(document.activeElement as HTMLElement);
		const to = { ArrowDown: (i + 1) % items.length, ArrowUp: (i - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[e.key];
		if (to === undefined) return;
		e.preventDefault();
		items[to].focus();
	}
</script>

<button
	bind:this={trigger}
	class="pick"
	class:compact
	type="button"
	popovertarget={uid}
	aria-haspopup="menu"
	aria-label="{m.common_language()}: {nativeName(getLocale())}"
	onkeydown={(e) => e.key === 'ArrowDown' && (e.preventDefault(), list?.showPopover())}
>
	<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" /></svg>
	<span>{nativeName(getLocale())}</span>
	<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
</button>

<div bind:this={list} id={uid} class="menu" popover="auto" role="menu" tabindex="-1" aria-label={m.common_language()} ontoggle={place} onkeydown={key}>
	{#each locales as l (l)}
		<button type="button" role="menuitemradio" aria-checked={l === getLocale()} lang={l} onclick={() => setLocale(l as Locale)}>
			<span>{nativeName(l)}</span>
			{#if l === getLocale()}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>{/if}
		</button>
	{/each}
</div>

<style>
	.pick {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 34px;
		padding: 0 8px 0 10px;
		border: 1px solid var(--line-strong);
		border-radius: 8px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 13.5px;
		cursor: pointer;
	}
	.pick:hover,
	.pick:has(+ :popover-open) {
		color: var(--text);
	}
	.pick:focus-visible {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
	}
	/* in the app it is a button like the ones next to it; the quiet look is for the landing page */
	.pick:not(.compact) {
		background: var(--raised);
		color: var(--text);
		font-weight: 500;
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
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.chev {
		width: 14px;
		height: 14px;
		opacity: 0.7;
	}

	.menu {
		position: fixed;
		inset: auto;
		margin: 0;
		padding: 4px;
		border: 1px solid var(--line-strong);
		border-radius: 10px;
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-pop);
		transition: opacity 0.12s ease, translate 0.12s ease, display 0.12s allow-discrete, overlay 0.12s allow-discrete;
	}
	.menu:not(:popover-open) {
		opacity: 0;
		translate: 0 -4px;
	}
	@starting-style {
		.menu:popover-open {
			opacity: 0;
			translate: 0 -4px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.menu {
			transition: none;
		}
	}
	.menu button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		width: 100%;
		height: 34px;
		padding: 0 10px;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: inherit;
		font: inherit;
		font-size: 13.5px;
		text-align: left;
		cursor: pointer;
	}
	.menu button:hover,
	.menu button:focus-visible {
		background: var(--accent-wash);
		outline: none;
	}
	.menu button[aria-checked='true'] {
		color: var(--accent-text);
	}
	.menu svg {
		width: 15px;
		height: 15px;
		stroke-width: 2;
	}
</style>
