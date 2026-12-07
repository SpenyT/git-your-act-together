<script lang="ts" generics="T extends string | number">
	// A themed dropdown in place of the native <select>, whose open list can't be styled. The list
	// is a native popover (top layer: never clipped by a dialog or card), shows at most `maxVisible`
	// options and scrolls beyond that. Keyboard: arrows, Home/End, type to jump, Enter/Space to
	// pick, Esc to close.
	import { flushSync, type Snippet } from 'svelte';
	import type { Row } from '#lib/supabase.js';
	import ProjectTag from './ProjectTag.svelte';

	type Option = {
		value: T;
		label: string;
		/** Shown as the project tag (colour dot + code) before the label. */
		project?: Row<'projects'>;
		/** A heading is shown above the first option of each new group. */
		group?: string;
		/** How far in it sits under the one above (a sub-project): 0 at the top. */
		depth?: number;
		disabled?: boolean;
	};

	let {
		value = $bindable(),
		options,
		onchange,
		onpick,
		lead,
		disabled = false,
		ariaLabel,
		maxVisible = 6
	}: {
		value: T;
		options: Option[];
		onchange?: (v: T) => void;
		/** Called on every pick, the chosen option again included. */
		onpick?: (v: T) => void;
		/** Shown in the button before the chosen option, such as "Sort:". */
		lead?: Snippet;
		disabled?: boolean;
		ariaLabel?: string;
		maxVisible?: number;
	} = $props();

	const uid = $props.id();
	let trigger = $state<HTMLButtonElement>();
	let list = $state<HTMLElement>();
	const current = $derived(options.find((o) => o.value === value));
	// WCAG 2.5.3 (label in name): the button shows the chosen option, so its name has to say it too
	const name = $derived(ariaLabel && current?.label ? `${ariaLabel}: ${current.label}` : ariaLabel);
	// A disabled option is a placeholder: the closed button shows it, the list does not.
	const listed = $derived(options.filter((o) => !o.disabled));

	function pick(o: Option) {
		list?.hidePopover();
		onpick?.(o.value);
		if (o.value !== value) {
			value = o.value;
			onchange?.(o.value);
		}
	}

	// The options exist only while the list is open: a closed one (a dialog's list of every open item)
	// would otherwise build hundreds of rows on every page and every change of the data. They are built
	// before the list shows, so it opens already filled and `place` can measure it.
	let open = $state(false);
	function build(e: ToggleEvent) {
		if (e.newState === 'open') flushSync(() => (open = true));
	}

	// Under the button, or above it when there is no room, always inside the viewport.
	function place(e: ToggleEvent) {
		if (e.newState === 'closed') open = false;
		if (e.newState !== 'open' || !trigger || !list) return;
		const t = trigger.getBoundingClientRect();
		list.style.width = `${t.width}px`;
		const h = list.offsetHeight;
		list.style.top = `${t.bottom + 4 + h > innerHeight - 8 ? Math.max(8, t.top - 4 - h) : t.bottom + 4}px`;
		list.style.left = `${Math.min(Math.max(8, t.left), innerWidth - t.width - 8)}px`;
		const on = list.querySelector<HTMLElement>('[aria-selected="true"]') ?? list.querySelector<HTMLElement>('[role="option"]:not(:disabled)');
		on?.focus();
		on?.scrollIntoView({ block: 'nearest' });
	}

	let typed = '';
	let typedAt = 0;
	function key(e: KeyboardEvent) {
		const items = [...list!.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)')];
		const i = items.indexOf(document.activeElement as HTMLButtonElement);
		let to: number | undefined;
		if (e.key === 'ArrowDown') to = (i + 1) % items.length;
		else if (e.key === 'ArrowUp') to = (i - 1 + items.length) % items.length;
		else if (e.key === 'Home') to = 0;
		else if (e.key === 'End') to = items.length - 1;
		else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
			typed = Date.now() - typedAt > 700 ? e.key.toLowerCase() : typed + e.key.toLowerCase();
			typedAt = Date.now();
			const at = items.findIndex((b) => b.textContent!.trim().toLowerCase().startsWith(typed));
			if (at >= 0) to = at;
		}
		if (to === undefined) return;
		e.preventDefault();
		items[to].focus();
	}
</script>

{#snippet content(o: Option)}
	{#if o.project}<ProjectTag project={o.project} tip={false} />{/if}<span class="lbl">{o.label}</span>
{/snippet}

<button
	bind:this={trigger}
	class="input sel"
	type="button"
	{disabled}
	popovertarget={uid}
	aria-haspopup="listbox"
	aria-label={name}
	onkeydown={(e) => e.key === 'ArrowDown' && (e.preventDefault(), list?.showPopover())}
>
	{@render lead?.()}{#if current}{@render content(current)}{/if}
	<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
</button>

<div
	bind:this={list}
	id={uid}
	class="menu"
	style:--rows={maxVisible}
	popover="auto"
	role="listbox"
	tabindex="-1"
	aria-label={ariaLabel}
	onbeforetoggle={build}
	ontoggle={place}
	onkeydown={key}
	onclick={(e) => e.preventDefault()}
>
	{#if open}
		{#each listed as o, i (i)}
			{#if o.group && o.group !== listed[i - 1]?.group}<div class="grp" role="presentation">{o.group}</div>{/if}
			<button type="button" role="option" aria-selected={o.value === value} style:--depth={o.depth || null} onclick={() => pick(o)}>
				{@render content(o)}
				{#if o.value === value}<svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>{/if}
			</button>
		{/each}
	{/if}
</div>

<style>
	.sel {
		display: flex;
		align-items: center;
		gap: 8px;
		padding-right: 34px;
		position: relative;
		text-align: left;
		cursor: pointer;
	}
	.sel:disabled {
		opacity: 0.55;
		cursor: default;
	}
	.lbl {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* the project code keeps its width, so it is the title that gives way (with an ellipsis); a tag
	   allowed to shrink would spill its text over the title */
	.sel :global(.tag),
	.menu button :global(.tag) {
		flex: none;
	}
	.chev {
		position: absolute;
		right: 10px;
		top: 50%;
		translate: 0 -50%;
		width: 16px;
		height: 16px;
		fill: none;
		stroke: var(--muted);
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
		transition: rotate 0.15s ease-out;
	}
	.sel:has(+ :popover-open) .chev {
		rotate: 180deg;
	}

	.menu {
		position: fixed;
		inset: auto;
		margin: 0;
		padding: 4px;
		box-sizing: border-box;
		/* `--rows` options, then scroll */
		max-height: calc(var(--rows) * 38px + 8px);
		overflow-y: auto;
		overscroll-behavior: contain;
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
		gap: 8px;
		width: 100%;
		min-height: 36px;
		padding: 6px 10px 6px calc(10px + var(--depth, 0) * 16px);
		box-sizing: border-box;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: inherit;
		font: inherit;
		font-size: 14px;
		text-align: left;
		cursor: pointer;
	}
	.menu button:hover:not(:disabled),
	.menu button:focus-visible {
		background: var(--accent-wash);
		outline: none;
	}
	.menu button[aria-selected='true'] {
		color: var(--accent-text);
	}
	.tick {
		flex: none;
		margin-left: auto;
		width: 15px;
		height: 15px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.grp {
		padding: 8px 10px 4px;
		font-size: 11.5px;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--faint);
	}
</style>
