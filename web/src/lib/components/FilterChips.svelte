<script lang="ts">
	import { tick } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { filters } from '#lib/state/filters.svelte.js';
	import { keyPrefs } from '#lib/state/key-prefs.svelte.js';
	import { projectColor } from '#lib/color.js';
	import { MOD, keyOff, plainKey, typing } from '#lib/shortcuts.js';
	import Icon from '#lib/components/Icon.svelte';

	// "All" and a summary of what is picked; the summary (or P) opens a palette where every click adds or
	// removes a project and it stays open, and Ctrl/⌘ (click or Enter) shows only that one.
	const uid = $props.id();
	const active = $derived(filters.ids);
	// a row per top-level project: picking one shows its sub-projects' work too
	const tops = $derived(data.projects.filter((c) => !c.parent_id));
	const byId = $derived(new Map(tops.map((c) => [c.id, c])));
	// in the order they were picked, so the newest token sits last
	const picked = $derived(active.map((id) => byId.get(id)).filter((c) => !!c));
	const label = $derived(picked.length ? `${picked[0].code}${picked.length > 1 ? ` +${picked.length - 1}` : ''}` : m.filter_projects());

	let dialog = $state<HTMLDialogElement>();
	let strip = $state<HTMLElement>();
	let input = $state<HTMLInputElement>();
	let list = $state<HTMLElement>();
	let open = $state(false);
	let q = $state('');
	let hi = $state(0);
	// the rows are only built while the palette is open
	const found = $derived(open ? tops.filter((c) => `${c.code} ${c.name}`.toLowerCase().includes(q.trim().toLowerCase())) : []);

	async function show() {
		q = '';
		hi = 0;
		open = true;
		await tick(); // the rows and the search box are only built while it is open
		dialog?.showModal();
		input?.focus();
	}
	const close = () => dialog?.close();
	// a click (or Enter) adds or removes; with Ctrl/⌘ it shows only that project and closes
	function pick(id: string, only: boolean) {
		if (only) {
			filters.set([id]);
			close();
		} else filters.toggle(id);
	}

	async function onkey(e: KeyboardEvent) {
		const n = found.length;
		if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) {
			e.preventDefault();
			hi = (hi + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
			await tick();
			list?.querySelector(`#${CSS.escape(`${uid}-${hi}`)}`)?.scrollIntoView({ block: 'nearest' });
		} else if (e.key === 'Enter' && found[hi]) {
			e.preventDefault();
			pick(found[hi].id, e.ctrlKey || e.metaKey);
			q = '';
		} else if (e.key === 'Backspace' && !q && active.length) {
			e.preventDefault();
			filters.set(active.slice(0, -1));
		}
	}

	// P opens it from anywhere on the page (a one-key shortcut, so it can be turned off in Settings)
	function onwindowkey(e: KeyboardEvent) {
		if (e.key.toLowerCase() !== 'p' || !plainKey(e) || keyOff(e) || e.defaultPrevented || e.isComposing || open || tops.length < 2) return;
		const t = e.target as Element;
		if (typing(t) || t.closest?.('dialog, [role="listbox"], [popover]')) return;
		e.preventDefault();
		show();
	}

	// the strip of picked projects: one line that scrolls sideways (wheel, trackpad or drag), its newest in view,
	// faded only on a side where more is hidden
	function edges() {
		if (!strip) return;
		strip.classList.toggle('l', strip.scrollLeft > 1);
		strip.classList.toggle('r', strip.scrollLeft < strip.scrollWidth - strip.clientWidth - 1);
	}
	$effect(() => {
		void picked.length;
		if (!open || !strip) return;
		strip.scrollLeft = strip.scrollWidth;
		edges();
	});
	$effect(() => {
		const el = strip;
		if (!el) return;
		// not passive: the wheel moves the strip, not the page behind the palette
		const wheel = (e: WheelEvent) => {
			if (el.scrollWidth <= el.clientWidth) return;
			e.preventDefault();
			el.scrollLeft += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
		};
		// a mouse drag pulls it too (touch scrolls it natively)
		let drag: { x: number; left: number } | null = null;
		const down = (e: PointerEvent) => {
			if (e.button !== 0 || e.pointerType !== 'mouse' || (e.target as Element).closest('button')) return;
			drag = { x: e.clientX, left: el.scrollLeft };
			el.setPointerCapture(e.pointerId);
		};
		const move = (e: PointerEvent) => drag && (el.scrollLeft = drag.left - (e.clientX - drag.x));
		const up = () => (drag = null);
		const on = [['wheel', wheel], ['pointerdown', down], ['pointermove', move], ['pointerup', up]] as const;
		for (const [t, f] of on) el.addEventListener(t, f as (e: Event) => void, { passive: t !== 'wheel' });
		return () => on.forEach(([t, f]) => el.removeEventListener(t, f as (e: Event) => void));
	});
</script>

<svelte:window onkeydown={onwindowkey} />

{#if tops.length > 1}
	<div class="grp" role="group" aria-label={m.filter_label()}>
		<button type="button" aria-pressed={!picked.length} onclick={() => filters.set([])}>{m.filter_all()}</button>
		<button type="button" class="sum" aria-pressed={picked.length > 0} aria-haspopup="dialog" aria-keyshortcuts={keyPrefs.single ? 'P' : undefined} onclick={show}>
			{#if picked.length}
				<span class="dots" aria-hidden="true">{#each picked.slice(0, 3) as c (c.id)}<i style="background: {projectColor(c.color)}"></i>{/each}</span>
			{/if}
			<span class="lbl">{label}</span>
			{#if keyPrefs.single}<kbd aria-hidden="true">P</kbd>{/if}
		</button>
	</div>

	<dialog bind:this={dialog} aria-label={m.filter_open()} onclose={() => (open = false)} onclick={(e) => e.target === dialog && close()}>
		{#if open}
			<div class="find">
				<Icon name="search" size={16} />
				<input
					bind:this={input}
					type="search"
					bind:value={q}
					oninput={() => (hi = 0)}
					onkeydown={onkey}
					placeholder={m.filter_find()}
					aria-label={m.filter_find()}
					maxlength="60"
					role="combobox"
					aria-expanded="true"
					aria-controls="{uid}-list"
					aria-activedescendant={found[hi] ? `${uid}-${hi}` : undefined}
					autocomplete="off"
				/>
			</div>
			<div bind:this={strip} class="strip" onscroll={edges}>
				{#each picked as c (c.id)}
					<span class="tok" style="--c: {projectColor(c.color)}">
						<i></i>{c.code}
						<button type="button" class="x" aria-label={m.filter_remove({ code: c.code })} onclick={() => filters.toggle(c.id)}><Icon name="x" size={12} /></button>
					</span>
				{:else}
					<span class="empty">{m.filter_strip_empty({ mod: MOD })}</span>
				{/each}
			</div>
			<div bind:this={list} id="{uid}-list" class="rows" role="listbox" aria-multiselectable="true" aria-label={m.filter_label()}>
				{#each found as c, i (c.id)}
					{@const on = active.includes(c.id)}
					<!-- focus stays in the search box (aria-activedescendant); a click must not take it -->
					<div
						id="{uid}-{i}"
						class="row"
						class:hi={i === hi}
						role="option"
						aria-selected={on}
						tabindex="-1"
						onpointerdown={(e) => e.preventDefault()}
						onpointermove={() => (hi = i)}
						onclick={(e) => pick(c.id, e.ctrlKey || e.metaKey)}
						onkeydown={() => {}}
					>
						<i style="background: {projectColor(c.color)}"></i>
						<b>{c.code}</b>
						<span class="nm">{c.name}</span>
						<span class="box" class:on style="--c: {projectColor(c.color)}" aria-hidden="true">{#if on}<Icon name="check" size={12} />{/if}</span>
					</div>
				{:else}
					<p class="none">{m.filter_none()}</p>
				{/each}
			</div>
			<div class="foot">
				<span class="keys"><kbd>↵</kbd>{m.filter_key_toggle()}</span>
				<span class="keys"><kbd>{MOD}</kbd><kbd>↵</kbd>{m.filter_key_only()}</span>
				<span class="keys"><kbd>Esc</kbd>{m.filter_key_close()}</span>
				{#if picked.length}<button type="button" class="btn btn-ghost" onclick={() => (filters.set([]), close())}>{m.filter_all_projects()}</button>{/if}
			</div>
		{/if}
	</dialog>
{/if}

<style>
	/* "All" and the summary, one group like the view switch */
	.grp {
		flex: none;
		width: fit-content; /* in a column (the board), never stretched across */
		max-width: 100%;
		display: inline-flex;
		gap: 2px;
		padding: 3px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--surface);
	}
	.grp button {
		height: 26px;
		padding: 0 12px;
		display: inline-flex;
		align-items: center;
		gap: 7px;
		border: 0;
		border-radius: 7px;
		background: none;
		color: var(--muted);
		font: inherit;
		font-size: 13px;
		cursor: pointer;
		transition:
			background-color 0.2s var(--ease-out-expo),
			color 0.2s var(--ease-out-expo);
	}
	.grp button:hover {
		color: var(--text);
	}
	.grp button[aria-pressed='true'] {
		background: var(--raised);
		color: var(--text);
		box-shadow: inset 0 0 0 1px var(--line-strong);
	}
	.sum {
		max-width: 220px;
		padding-right: 5px !important;
	}
	.lbl {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dots {
		display: inline-flex;
	}
	.dots i {
		width: 9px;
		height: 9px;
		border-radius: 3px;
		box-shadow: 0 0 0 2px var(--surface);
	}
	.dots i + i {
		margin-left: -2px;
	}
	kbd {
		padding: 0 5px;
		min-width: 18px;
		box-sizing: border-box;
		border: 1px solid var(--line-strong);
		border-radius: 4px;
		font: inherit;
		font-size: 11px;
		line-height: 16px;
		text-align: center;
		color: var(--muted);
	}
	@media (pointer: coarse) {
		.sum kbd,
		.foot .keys {
			display: none;
		}
	}

	/* the palette */
	dialog {
		width: min(480px, calc(100vw - 24px));
		max-height: min(72dvh, 600px);
		margin: 10vh auto auto;
		padding: 8px;
		border: 1px solid var(--line-strong);
		border-radius: 14px;
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-pop);
		overflow: hidden;
	}
	dialog[open] {
		display: flex;
		flex-direction: column;
		animation: pop 0.22s var(--ease-out-expo);
	}
	dialog::backdrop {
		background: var(--overlay);
	}
	@keyframes pop {
		from {
			transform: translateY(-6px) scale(0.985);
			opacity: 0;
		}
	}
	.find {
		display: flex;
		align-items: center;
		gap: 10px;
		height: 42px;
		padding: 0 10px;
		color: var(--muted);
	}
	.find input {
		flex: 1;
		min-width: 0;
		height: 100%;
		border: 0;
		outline: none;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 15px;
	}
	.find input::placeholder {
		color: var(--faint);
	}
	.find input::-webkit-search-cancel-button {
		display: none;
	}

	/* picked projects: one line, never taller, scrolls sideways */
	.strip {
		--fl: #000;
		--fr: #000;
		flex: none;
		display: flex;
		align-items: center;
		gap: 6px;
		height: 40px;
		padding: 0 28px 6px 10px;
		margin-bottom: 6px;
		border-bottom: 1px solid var(--line);
		overflow-x: auto;
		overscroll-behavior-x: contain;
		scrollbar-width: none;
		user-select: none;
		mask-image: linear-gradient(to right, var(--fl), #000 24px, #000 calc(100% - 28px), var(--fr));
	}
	.strip::-webkit-scrollbar {
		display: none;
	}
	.strip:global(.l) {
		--fl: transparent;
	}
	.strip:global(.r) {
		--fr: transparent;
	}
	.tok {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 28px;
		padding: 0 2px 0 9px;
		border-radius: 7px;
		background: color-mix(in srgb, var(--c) 20%, var(--raised));
		font-size: 12.5px;
		font-weight: 600;
		animation: tok-in 0.22s var(--ease-out-expo);
	}
	@keyframes tok-in {
		from {
			opacity: 0;
			transform: translateY(2px);
		}
	}
	.tok i {
		width: 7px;
		height: 7px;
		border-radius: 2px;
		background: var(--c);
	}
	.x {
		width: 24px;
		height: 24px;
		display: grid;
		place-items: center;
		padding: 0;
		border: 0;
		border-radius: 5px;
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.x:hover {
		color: var(--text);
		background: color-mix(in srgb, var(--text) 8%, transparent);
	}
	.empty {
		font-size: 12.5px;
		color: var(--faint);
		white-space: nowrap;
	}

	.rows {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-height: 0;
		overflow-y: auto;
		padding: 2px 0 6px;
		scrollbar-width: thin;
		scrollbar-color: var(--line-strong) transparent;
	}
	.row {
		flex: none;
		display: grid;
		grid-template-columns: 8px auto minmax(0, 1fr) 16px;
		align-items: center;
		gap: 12px;
		height: 36px;
		padding: 0 10px;
		border-radius: 7px;
		color: var(--muted);
		font-size: 13px;
		cursor: pointer;
	}
	.row.hi {
		background: var(--hover);
	}
	.row i {
		width: 8px;
		height: 8px;
		border-radius: 2px;
	}
	.row b {
		font-weight: 600;
		color: var(--text);
	}
	.nm {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.box {
		width: 16px;
		height: 16px;
		box-sizing: border-box;
		border-radius: 4px;
		border: 1.5px solid var(--control-line);
		display: grid;
		place-items: center;
		color: var(--bg);
		transition:
			background-color 0.15s ease-out,
			border-color 0.15s ease-out;
	}
	.box.on {
		background: var(--c);
		border-color: var(--c);
	}
	.none {
		margin: 10px;
		color: var(--muted);
		font-size: 13px;
	}
	.foot {
		flex: none;
		display: flex;
		align-items: center;
		gap: 14px;
		min-height: 36px;
		padding: 6px 4px 0 8px;
		border-top: 1px solid var(--line);
		font-size: 12px;
		color: var(--muted);
	}
	.keys {
		white-space: nowrap;
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
	.keys kbd + kbd {
		margin-left: -1px;
	}
	.keys kbd:last-of-type {
		margin-right: 2px;
	}
	.foot .btn {
		margin-left: auto;
		height: 28px;
		padding: 0 10px;
		font-size: 12.5px;
	}
	@media (prefers-reduced-motion: reduce) {
		dialog[open],
		.tok {
			animation: none;
		}
	}
</style>
