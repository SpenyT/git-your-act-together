<script lang="ts">
	// The change log beside the commit line. Its own component, so the commit line expanding
	// (lint messages, the formats list) never moves it, and the other way round.
	import { getLocale } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';

	let expanded = $state(false);

	// "5m", "2h", "3d" ago, in the app's language
	function ago(iso: string): string {
		const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
		const rtf = new Intl.RelativeTimeFormat(getLocale(), { numeric: 'auto', style: 'narrow' });
		if (s < 45) return rtf.format(0, 'second');
		if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
		if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
		return rtf.format(-Math.round(s / 86400), 'day');
	}
	const shown = $derived(data.commits.slice(0, expanded ? 12 : 4));
</script>

<aside class="log" class:compact={!expanded} aria-label={m.commit_log()}>
	<div class="lh">{m.commit_log()}</div>
	{#each shown as c (c.id)}
		<button class="c" class:new={c === data.commits[0]} disabled={!c.item_id || !data.itemById.has(c.item_id)} onclick={() => c.item_id && (ui.editing = c.item_id)}>
			<span class="sha">{c.hash.slice(0, 7)}</span><span class="msg">{c.message}</span><span class="dd">{ago(c.at)}</span>
		</button>
	{:else}
		<p class="empty">{m.commit_log_empty()}</p>
	{/each}
	{#if data.commits.length > 2}
		<button class="more" class:few={data.commits.length <= 4} onclick={() => (expanded = !expanded)}>{expanded ? m.commit_log_less() : m.commit_log_more()}</button>
	{/if}
</aside>

<style>
	.log {
		border: 1px solid var(--line);
		border-radius: 12px;
		background: var(--surface);
		min-width: 0;
		font-family: ui-monospace, monospace;
		font-variant-numeric: tabular-nums;
	}
	.log {
		display: flex;
		flex-direction: column;
		font-size: 12.5px;
		overflow: hidden;
	}
	.lh {
		padding: 10px 14px;
		border-bottom: 1px solid var(--line);
		color: var(--faint);
	}
	.c {
		display: flex;
		gap: 10px;
		width: 100%;
		padding: 9px 14px;
		border: 0;
		border-bottom: 1px solid var(--line);
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		white-space: nowrap;
		cursor: pointer;
	}
	.c:disabled {
		cursor: default;
	}
	.c:not(:disabled):hover {
		background: var(--hover);
	}
	.c:focus-visible,
	.more:focus-visible {
		outline: 2px solid var(--accent-text);
		outline-offset: -2px;
	}
	.msg {
		min-width: 0;
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.sha,
	.dd {
		color: var(--accent-text);
	}
	.dd {
		flex: none;
		color: var(--faint);
	}
	.new .sha {
		color: var(--ok);
	}
	.more {
		padding: 8px 14px;
		border: 0;
		background: none;
		color: var(--muted);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.more:hover {
		color: var(--text);
	}
	.empty {
		margin: 0;
		padding: 12px 14px;
		color: var(--faint);
		white-space: normal;
	}

	/* phones: Today comes first, so the log shows only its two newest commits until opened */
	@media (max-width: 899px) {
		.log.compact .c:nth-child(n + 4) {
			display: none;
		}
	}
	@media (min-width: 900px) {
		.more.few {
			display: none;
		}
	}
</style>
