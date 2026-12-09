<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { GO, MOD } from '#lib/shortcuts.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { keyPrefs } from '#lib/state/key-prefs.svelte.js';
	import Icon from './Icon.svelte';

	let dialog: HTMLDialogElement;
	$effect(() => {
		if (ui.keys && !dialog.open) dialog.showModal();
		else if (!ui.keys && dialog.open) dialog.close();
	});

	const mod = MOD;
	// each shortcut: its keys (a list is a sequence, "or" lets either work) and what it does
	const groups: { title: () => string; rows: { keys: string[][]; what: () => string }[] }[] = [
		{
			title: m.kb_group_anywhere,
			rows: [
				{ keys: [['N']], what: m.nav_new_item },
				{ keys: [['P']], what: m.kb_filter },
				{ keys: [[mod, 'K']], what: m.search_open },
				{ keys: [['C'], ['/']], what: m.kb_commit },
				{ keys: [[mod, 'Z']], what: m.common_undo },
				{ keys: [[mod, 'Y'], [mod, 'Shift', 'Z']], what: m.common_redo },
				{ keys: [['?']], what: m.kb_help }
			]
		},
		{ title: m.kb_group_go, rows: GO.map((g) => ({ keys: [['G', g.key.toUpperCase()]], what: g.label })) },
		{
			title: m.kb_group_bar,
			rows: [
				{ keys: [['Tab']], what: m.kb_bar_tab },
				{ keys: [['↑'], ['↓']], what: m.kb_bar_arrows },
				{ keys: [['Esc']], what: m.kb_bar_esc }
			]
		},
		{ title: m.nav_today, rows: [{ keys: [['E']], what: m.kb_edit_layout }] },
		{
			title: m.nav_timeline,
			rows: [
				{ keys: [['←'], ['→']], what: m.kb_tl_move },
				{ keys: [['T']], what: m.kb_tl_today },
				{ keys: [['1'], ['2'], ['3']], what: m.kb_tl_views }
			]
		}
	];
</script>

<dialog bind:this={dialog} aria-labelledby="kb-h" onclose={() => (ui.keys = false)} onclick={(e) => e.target === dialog && (ui.keys = false)}>
	<header>
		<h2 id="kb-h">{m.kb_title()}</h2>
		<button type="button" class="btn btn-ghost icon-btn" aria-label={m.common_close()} onclick={() => (ui.keys = false)}><Icon name="x" size={16} /></button>
	</header>
	<div class="body">
		{#if !keyPrefs.single}<p class="off">{m.kb_off()} <a href="/settings#set-keys" onclick={() => (ui.keys = false)}>{m.kb_off_link()}</a></p>{/if}
		{#each groups as g (g.title())}
			<section>
				<h3>{g.title()}</h3>
				<dl>
					{#each g.rows as r (r.what())}
						<dt>
							{#each r.keys as combo, ci (ci)}
								{#if ci}<span class="or">{m.kb_or()}</span>{/if}
								<span class="combo">
									{#each combo as k, ki (ki)}{#if ki && combo[0] === 'G'}<span class="then">{m.kb_then()}</span>{/if}<kbd>{k}</kbd>{/each}
								</span>
							{/each}
						</dt>
						<dd>{r.what()}</dd>
					{/each}
				</dl>
			</section>
		{/each}
	</div>
</dialog>

<style>
	dialog {
		width: min(520px, calc(100vw - 24px));
		max-height: min(calc(100dvh - 12vh - 24px), 720px);
		margin: 12vh auto auto;
		padding: 0;
		border: 1px solid var(--line-strong);
		border-radius: 14px;
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-pop);
	}
	dialog[open] {
		display: flex;
		flex-direction: column;
		animation: pop 0.35s var(--ease-out-expo);
	}
	dialog::backdrop {
		background: var(--overlay);
	}
	@keyframes pop {
		from {
			transform: translateY(8px) scale(0.98);
			opacity: 0;
		}
	}
	.off {
		margin: 0 0 4px;
		color: var(--muted);
		font-size: 13px;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 14px 16px 6px 20px;
	}
	h2 {
		margin: 0;
		font-size: 16px;
	}
	.body {
		display: grid;
		gap: 16px;
		padding: 8px 20px 20px;
		overflow-y: auto;
	}
	h3 {
		margin: 0 0 6px;
		color: var(--muted);
		font-size: 11.5px;
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 6px 18px;
		margin: 0;
		align-items: center;
	}
	dt {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 6px;
		align-items: center;
	}
	dd {
		margin: 0;
		font-size: 13.5px;
	}
	.combo {
		display: inline-flex;
		gap: 4px;
		align-items: center;
	}
	.or,
	.then {
		color: var(--muted);
		font-size: 11.5px;
	}
	kbd {
		min-width: 22px;
		padding: 2px 6px;
		border: 1px solid var(--line-strong);
		border-bottom-width: 2px;
		border-radius: 5px;
		background: var(--bg);
		font: inherit;
		font-size: 12px;
		font-weight: 600;
		text-align: center;
	}
</style>
