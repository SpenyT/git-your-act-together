<script lang="ts">
	import type { Snippet } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from '#lib/components/Icon.svelte';
	import TipHost from '#lib/components/TipHost.svelte';

	// A small modal form: a title, fields, Cancel and Save. `extra` goes at the start of the footer (a Delete button).
	// `okLabel` renames Save; `danger` makes it read as destructive. `wide` gives the form more room; `onexpand` adds a
	// button by the close one that takes the form to a page of its own.
	let {
		open = $bindable(false),
		title,
		ok = true,
		okLabel,
		danger = false,
		wide = false,
		onexpand,
		onopen,
		onsave,
		children,
		extra
	}: { open?: boolean; title: string; ok?: boolean; okLabel?: string; danger?: boolean; wide?: boolean; onexpand?: () => void; onopen?: () => void; onsave: () => void; children: Snippet; extra?: Snippet } = $props();

	let dialog: HTMLDialogElement;
	const id = $props.id();

	$effect(() => {
		if (open && !dialog.open) {
			onopen?.();
			dialog.showModal();
		} else if (!open && dialog.open) dialog.close();
	});

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!ok) return;
		onsave();
		open = false;
	}
</script>

<dialog bind:this={dialog} class="sheet" class:wide aria-labelledby={id} onclose={() => (open = false)} onclick={(e) => e.target === dialog && (open = false)}>
	<!-- built only while open: a closed sheet on every page cost the page its fields (40 ms on Organize, 4x CPU) -->
	{#if open}
		<form onsubmit={submit}>
			<header>
				<h2 {id}>{title}</h2>
				<span class="sp"></span>
				{#if onexpand}<button type="button" class="btn btn-ghost icon-btn" aria-label={m.common_expand()} onclick={onexpand}><Icon name="expand" size={16} /></button>{/if}
				<button type="button" class="btn btn-ghost icon-btn" aria-label={m.common_close()} onclick={() => (open = false)}><Icon name="x" size={16} /></button>
			</header>
			<div class="body">{@render children()}</div>
			<footer>
				{@render extra?.()}
				<span class="sp"></span>
				<button type="button" class="btn btn-ghost" onclick={() => (open = false)}>{m.common_cancel()}</button>
				<button class="btn btn-primary" class:danger disabled={!ok}>{okLabel ?? m.common_save()}</button>
			</footer>
		</form>
		<TipHost /><!-- a modal dialog makes the page's tip inert: it holds its own -->
	{/if}
</dialog>

<style>
	.sheet {
		width: min(460px, 100%);
		max-width: 100%;
		margin: auto;
		padding: 0;
		border: 1px solid var(--line-strong);
		border-radius: 14px;
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-pop);
	}
	.sheet.wide {
		width: min(580px, 100%);
	}
	/* desktop: centre on the page area, not the window (the sidebar is 236px, see the app layout) */
	@media (min-width: 900px) {
		.sheet {
			inset-inline-start: 236px;
		}
	}
	.sheet::backdrop {
		background: var(--overlay);
	}
	header,
	footer {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 12px 12px 10px 18px;
	}
	header {
		border-bottom: 1px solid var(--line);
	}
	footer {
		justify-content: flex-end;
		gap: 8px;
		border-top: 1px solid var(--line);
	}
	h2 {
		margin: 0;
		font-size: 15px;
		font-weight: 600;
	}
	.body {
		padding: 14px 18px 16px;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.body :global(.field) {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		padding: 0;
		border: 0;
		min-width: 0;
	}
	.body :global(textarea) {
		resize: vertical;
		font: inherit;
	}
	.body :global(.err) {
		color: var(--danger);
		font-size: 12.5px;
	}
	.sp {
		flex: 1;
	}
</style>
