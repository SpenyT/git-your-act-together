<script lang="ts">
	import { page } from '$app/state';

	// The rough shape of the page being opened, so the real one lands in place.
	const kind = $derived(page.url.pathname.split('/')[1] || 'today');
	const n = (k: number) => Array.from({ length: k }, (_, i) => i);
</script>

<!-- Stands in for the page while the first load runs. Invisible for the first 150 ms so a fast load never flickers. -->
<div class="app-page sk" style:--page-w={kind === 'board' ? 'none' : undefined} aria-hidden="true">
	<div class="b title"></div>
	{#if kind === 'study'}
		<div class="b timer"></div>
	{:else if kind === 'calendar'}
		<div class="split">
			<div class="month">{#each n(35) as i (i)}<div class="b cell"></div>{/each}</div>
			<div class="b side"></div>
		</div>
	{:else if kind === 'timeline'}
		<div class="rows">
			{#each n(6) as i (i)}<div class="b row" style:margin-left="{(i * 7) % 30}%" style:width="{30 + ((i * 13) % 40)}%"></div>{/each}
		</div>
	{:else if kind === 'board'}
		<div class="b strip"></div>
		<div class="cols">{#each n(4) as i (i)}<div class="b col"></div>{/each}</div>
	{:else if kind === 'import' || kind === 'settings'}
		<div class="b strip"></div>
		{#each n(3) as i (i)}<div class="b block"></div>{/each}
	{:else}
		<div class="grid">
			<div class="b card"></div>
			<div class="b card"></div>
			<div class="b card tall"></div>
		</div>
	{/if}
</div>

<style>
	.sk {
		opacity: 0;
		animation: sk-in 0.3s 0.15s var(--ease-out-expo) forwards;
	}
	@keyframes sk-in {
		to {
			opacity: 1;
		}
	}
	.b {
		position: relative;
		overflow: hidden;
		border-radius: 12px;
		background: var(--surface);
		border: 1px solid var(--line-strong);
	}
	.b::after {
		content: '';
		position: absolute;
		inset: 0;
		background: linear-gradient(100deg, transparent 30%, var(--line-strong) 50%, transparent 70%);
		opacity: 0.35;
		transform: translateX(-100%);
		animation: shimmer 1.6s infinite;
	}
	@keyframes shimmer {
		to {
			transform: translateX(100%);
		}
	}
	.title {
		height: 28px;
		width: min(260px, 60%);
	}
	.strip {
		height: 40px;
		width: min(520px, 100%);
	}
	.grid {
		display: grid;
		gap: 16px;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
	}
	.card {
		height: 150px;
	}
	.tall {
		height: 220px;
	}
	.timer {
		height: min(560px, 70vh);
		width: min(640px, 100%);
		margin: 0 auto;
	}
	.split {
		display: grid;
		gap: 20px;
		grid-template-columns: minmax(0, 1fr) 320px;
	}
	.month {
		display: grid;
		gap: 6px;
		grid-template-columns: repeat(7, 1fr);
	}
	.cell {
		aspect-ratio: 1.3;
		border-radius: 8px;
	}
	.side {
		min-height: 320px;
	}
	.rows {
		display: grid;
		gap: 14px;
	}
	.row {
		height: 32px;
		border-radius: 8px;
	}
	.cols {
		display: grid;
		gap: 16px;
		grid-template-columns: repeat(4, minmax(220px, 1fr));
		overflow: hidden;
	}
	.col {
		height: min(520px, 65vh);
	}
	.block {
		height: 160px;
	}
	@media (max-width: 860px) {
		.split {
			grid-template-columns: 1fr;
		}
		.side {
			display: none;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.b::after {
			display: none;
		}
	}
</style>
