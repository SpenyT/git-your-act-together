<script lang="ts">
	import Loader from './Loader.svelte';
</script>

<!-- Stands in for the page while the first load runs. Invisible for the first 150 ms so a fast load never flickers. -->
<div class="sk" aria-hidden="true">
	<div class="bar title"></div>
	<div class="grid">
		<div class="bar card"></div>
		<div class="bar card"></div>
		<div class="bar card tall"></div>
	</div>
	<div class="spin"><Loader size={44} /></div>
</div>

<style>
	.sk {
		position: relative;
		display: grid;
		gap: 20px;
		opacity: 0;
		animation: sk-in 0.3s 0.15s var(--ease-out-expo) forwards;
	}
	@keyframes sk-in {
		to {
			opacity: 1;
		}
	}
	.grid {
		display: grid;
		gap: 16px;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
	}
	.bar {
		position: relative;
		overflow: hidden;
		border-radius: 12px;
		background: var(--surface);
		border: 1px solid var(--line-strong);
	}
	.title {
		height: 28px;
		width: min(260px, 60%);
	}
	.card {
		height: 150px;
	}
	.tall {
		height: 220px;
	}
	.bar::after {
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
	.spin {
		position: fixed;
		inset: 0;
		display: grid;
		place-items: center;
		pointer-events: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.bar::after {
			display: none;
		}
	}
</style>
