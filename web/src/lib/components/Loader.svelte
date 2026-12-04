<script lang="ts">
	// A ring is drawn, the line carries on into a checkmark, slows at its corner, then runs off the end.
	// The same drawing and timing are inlined in app.html as the splash; keep them in step.
	let { size = 56 }: { size?: number } = $props();
</script>

<svg class="loader" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
	<circle class="t" cx="32" cy="32" r="28" />
	<path class="r" pathLength="1" d="M32 4a28 28 0 1 1 0 56a28 28 0 1 1 0-56" />
	<path class="c" pathLength="1" d="M20 33l8.5 8.5L44 24" />
</svg>

<style>
	.loader {
		fill: none;
		stroke-width: 3;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.t {
		stroke: var(--line-strong);
		opacity: 0.45;
	}
	.r,
	.c {
		stroke: var(--accent-fill);
		stroke-dasharray: 1 1;
		animation: 2.4s infinite draw;
	}
	.c {
		animation-name: draw-check;
	}
	@keyframes draw {
		0% {
			stroke-dashoffset: 1;
		}
		38% {
			stroke-dashoffset: 0;
			animation-timing-function: ease-out;
		}
		84% {
			stroke-dashoffset: 0;
			animation-timing-function: ease-in;
		}
		100% {
			stroke-dashoffset: -1;
		}
	}
	@keyframes draw-check {
		0%,
		36% {
			stroke-dashoffset: 1;
			animation-timing-function: ease-out;
		}
		50% {
			stroke-dashoffset: 0.68;
			animation-timing-function: linear;
		}
		60% {
			stroke-dashoffset: 0.6;
			animation-timing-function: ease-in-out;
		}
		72%,
		80% {
			stroke-dashoffset: 0;
			animation-timing-function: ease-in;
		}
		96%,
		100% {
			stroke-dashoffset: -1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.r,
		.c {
			animation: none;
			stroke-dashoffset: 0;
		}
	}
</style>
