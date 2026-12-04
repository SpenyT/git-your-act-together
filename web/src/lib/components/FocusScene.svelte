<script lang="ts">
	import type { Scene } from '#lib/state/timer-prefs.svelte.js';

	// Calm, looping scenes behind the focus timer: a night city, a bright forest, a sunset beach.
	// Drawn here as SVG from a seeded generator (so each looks the same every time and no image
	// ships). Each parallax layer is one tile drawn twice and slid by -50%, which loops without a
	// seam. Only transform and opacity move. `speed` 0 holds everything still.
	let { scene, speed, dim }: { scene: Scene; speed: number; dim: number } = $props();

	const W = 1200; // tile width in viewBox units; every tile is 1200 x 100

	function rng(seed: number) {
		return () => {
			seed = (seed + 0x6d2b79f5) | 0;
			let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}
	const f = (n: number) => +n.toFixed(1);

	/** A row of buildings, optionally with lit windows (three groups that fade in turn) and red antenna lights. */
	function skyline(seed: number, lo: number, hi: number, wlo: number, whi: number, fill: string, lit: boolean) {
		const r = rng(seed);
		const win: string[] = ['', '', ''];
		let body = '', red = '', x = 0;
		while (x < W) {
			const w = Math.min(wlo + r() * (whi - wlo), W - x);
			const h = lo + r() * (hi - lo);
			const top = 100 - h;
			body += `<rect x="${f(x)}" y="${f(top)}" width="${f(w + 0.6)}" height="${f(h)}" fill="${fill}"/>`;
			if (lit) {
				for (let cx = x + 6; cx + 8 < x + w - 2; cx += 16)
					for (let cy = top + 5; cy + 3 < 99; cy += 6)
						if (r() < 0.38) win[Math.floor(r() * 3)] += `<rect x="${f(cx)}" y="${f(cy)}" width="8" height="2.6"/>`;
				if (h > 70 && w > 40) {
					const ax = x + w / 2;
					body += `<rect x="${f(ax - 0.6)}" y="${f(top - 9)}" width="1.2" height="9" fill="${fill}"/>`;
					red += `<circle cx="${f(ax)}" cy="${f(top - 9)}" r="1.6"/>`;
				}
			}
			x += w + r() * 4;
		}
		return `${body}<g class="win w0">${win[0]}</g><g class="win w1">${win[1]}</g><g class="win w2">${win[2]}</g><g class="red">${red}</g>`;
	}

	/** A smooth rolling edge that meets itself at both ends (whole periods), filled down to the bottom. */
	function ridge(seed: number, base: number, amp: number, periods: number, fill: string) {
		const r = rng(seed);
		const [p1, p2] = [r() * 6.28, r() * 6.28];
		const y = (x: number) => base - amp * (0.5 + 0.34 * Math.sin((6.2832 * periods * x) / W + p1) + 0.16 * Math.sin((6.2832 * periods * 2.3 * x) / W + p2));
		let d = `M0 100`;
		for (let x = 0; x <= W; x += 12) d += `L${x} ${f(y(x))}`;
		return { path: `<path d="${d}L${W} 100Z" fill="${fill}"/>`, y };
	}

	/** Pines and round trees standing on a ridge (kept clear of the tile edges so the loop stays whole). */
	function trees(seed: number, y: (x: number) => number, n: number, size: number, shades: string[]) {
		const r = rng(seed);
		let out = '';
		for (let i = 0; i < n; i++) {
			const x = 30 + r() * (W - 60);
			const g = y(x) + 1;
			const s = size * (0.75 + r() * 0.5);
			const c = shades[Math.floor(r() * shades.length)];
			if (r() < 0.65) {
				out += `<rect x="${f(x - 1)}" y="${f(g - 3)}" width="2" height="3" fill="#3b2a1e"/>`;
				for (let k = 0; k < 3; k++) {
					const w = s * (1.7 - k * 0.45), top = g - s * (0.9 + k * 0.55);
					out += `<path d="M${f(x - w / 2)} ${f(top + s * 0.8)}L${f(x)} ${f(top - s * 0.2)}L${f(x + w / 2)} ${f(top + s * 0.8)}Z" fill="${c}"/>`;
				}
			} else {
				out += `<rect x="${f(x - 1)}" y="${f(g - s * 0.8)}" width="2" height="${f(s * 0.8)}" fill="#3b2a1e"/><ellipse cx="${f(x)}" cy="${f(g - s * 1.1)}" rx="${f(s * 0.95)}" ry="${f(s * 0.65)}" fill="${c}"/>`;
			}
		}
		return out;
	}

	function stars(seed: number, n: number) {
		const r = rng(seed);
		const g: string[] = ['', '', ''];
		for (let i = 0; i < n; i++) g[i % 3] += `<circle cx="${f(r() * W)}" cy="${f(r() * 660)}" r="${f(0.8 + r() * 1.3)}"/>`;
		return `<g class="tw t0">${g[0]}</g><g class="tw t1">${g[1]}</g><g class="tw t2">${g[2]}</g>`;
	}

	function clouds(seed: number) {
		const r = rng(seed);
		let out = '';
		for (let i = 0; i < 4; i++) {
			const x = 80 + i * 280 + r() * 100, y = 25 + r() * 40;
			for (const [dx, dy, rx, ry] of [[0, 0, 60, 14], [-34, 6, 38, 10], [36, 7, 42, 10], [6, -9, 34, 11]])
				out += `<ellipse cx="${f(x + dx)}" cy="${f(y + dy)}" rx="${rx}" ry="${ry}"/>`;
		}
		return out;
	}

	const city = {
		stars: stars(5, 70),
		far: skyline(11, 22, 62, 40, 90, '#1c2650', false),
		mid: skyline(23, 30, 78, 36, 80, '#121a3a', true),
		near: skyline(37, 34, 94, 44, 96, '#0a1029', true)
	};
	const fr = [ridge(3, 78, 30, 2, '#9fd89a'), ridge(8, 70, 34, 3, '#5db26f'), ridge(14, 66, 36, 3, '#2f8a4f')];
	const forest = {
		clouds: clouds(9),
		far: fr[0].path,
		mid: fr[1].path + trees(21, fr[1].y, 26, 7, ['#2f9a5a', '#3aa865', '#278850']),
		near: fr[2].path + trees(33, fr[2].y, 20, 10, ['#1f7442', '#26834a', '#18633a'])
	};
	const wv = [ridge(4, 55, 22, 5, '#9a3c6e'), ridge(6, 55, 24, 4, '#5e2a6c'), ridge(9, 55, 26, 3, '#341b5a')];
	const palm = `<path d="M96 300Q104 200 142 112" stroke="#1b0d22" stroke-width="9" fill="none" stroke-linecap="round"/>` +
		['M142 112Q96 58 40 92', 'M142 112Q112 46 82 30', 'M142 112Q150 40 196 36', 'M142 112Q186 68 240 100', 'M142 112Q90 96 62 138', 'M142 112Q196 100 226 142']
			.map((d) => `<path d="${d}" stroke="#1b0d22" stroke-width="7" fill="none" stroke-linecap="round"/>`)
			.join('');
	const bird = '<path d="M0 9Q7 0 14 9Q21 0 28 9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>';
</script>

<!-- eslint-disable svelte/no-at-html-tags -- every {@html} here is SVG this file builds from its own numbers; nothing user-supplied reaches it -->
{#snippet layer(html: string, cls: string)}
	<div class="layer {cls}">
		<svg viewBox="0 0 {W} 100" preserveAspectRatio="none">{@html html}</svg>
		<svg viewBox="0 0 {W} 100" preserveAspectRatio="none">{@html html}</svg>
	</div>
{/snippet}

{#snippet flock()}
	<div class="flock">
		{#each [0, 1, 2] as i (i)}
			<svg class="bird" viewBox="0 0 28 10" style="--i:{i}" width="26" height="9">{@html bird}</svg>
		{/each}
	</div>
{/snippet}

<div class="scene {scene}" class:still={!speed} style="--k:{speed || 1}; --dim:{dim}" aria-hidden="true">
	{#if scene === 'city'}
		<svg class="stars" viewBox="0 0 {W} 660" preserveAspectRatio="xMidYMid slice">{@html city.stars}</svg>
		<i class="moon"></i>
		{@render layer(city.far, 'far')}
		{@render layer(city.mid, 'mid')}
		{@render layer(city.near, 'near')}
		<div class="road"><i class="car" style="--n:0"></i><i class="car" style="--n:1"></i><i class="car" style="--n:2"></i></div>
	{:else if scene === 'forest'}
		<div class="sun"><svg viewBox="-50 -50 100 100">{#each [...Array(12).keys()] as i (i)}<path d="M-2.5 -22L0 -48L2.5 -22Z" transform="rotate({i * 30})" />{/each}</svg><i></i></div>
		{@render layer(forest.clouds, 'clouds')}
		{@render layer(forest.far, 'far')}
		{@render layer(forest.mid, 'mid')}
		{@render layer(forest.near, 'near')}
		{@render flock()}
		{#each [0, 1, 2, 3, 4, 5] as i (i)}<i class="leaf" style="--i:{i}"></i>{/each}
	{:else if scene === 'beach'}
		<i class="sunset"></i>
		<div class="sea"></div>
		<div class="glint">{#each [...Array(9).keys()] as i (i)}<i style="--i:{i}"></i>{/each}</div>
		{@render layer(wv[0].path, 'w0')}
		{@render layer(wv[1].path, 'w1')}
		{@render layer(wv[2].path, 'w2')}
		<i class="sand"></i>
		<svg class="palm l" viewBox="0 0 260 300">{@html palm}</svg>
		<svg class="palm r" viewBox="0 0 260 300">{@html palm}</svg>
		{@render flock()}
	{/if}
	<i class="shade"></i>
</div>

<style>
	.scene {
		--tone: 1;
		position: absolute;
		inset: 0;
		z-index: 0;
		overflow: hidden;
		border-radius: inherit;
		container-type: size;
		pointer-events: none;
		background: #0b0c0e;
	}
	.shade {
		position: absolute;
		inset: 0;
		background: rgb(0 0 0 / var(--dim));
	}
	.layer {
		position: absolute;
		left: 0;
		width: 200%;
		display: flex;
		animation: slide calc(var(--d) / var(--k)) linear infinite;
		will-change: transform;
	}
	.layer svg {
		flex: 0 0 50%;
		width: 50%;
		height: 100%;
		display: block;
	}
	@keyframes slide {
		to {
			transform: translateX(-50%);
		}
	}
	.scene.still * {
		animation-play-state: paused !important;
	}

	/* night city */
	.city {
		background: linear-gradient(#070b1f, #181f4b 55%, #3b2c60 82%, #7a4a74);
	}
	.stars {
		position: absolute;
		inset: 0 0 45% 0;
		width: 100%;
		height: 55%;
		fill: #fff;
	}
	.moon {
		position: absolute;
		top: 9%;
		right: 14%;
		width: 7cqmin;
		aspect-ratio: 1;
		border-radius: 50%;
		background: #f6f1dc;
		box-shadow: 0 0 5cqmin 1cqmin rgb(246 241 220 / 0.35);
	}
	.city .far {
		bottom: 12%;
		height: 42%;
		--d: 150s;
	}
	.city .mid {
		bottom: 7%;
		height: 50%;
		--d: 95s;
	}
	.city .near {
		bottom: 3.5%;
		height: 58%;
		--d: 60s;
	}
	.scene :global(.win) {
		fill: #ffd98a;
		animation: glow 9s ease-in-out infinite;
	}
	.scene :global(.w1) {
		animation-duration: 13s;
		animation-delay: -4s;
	}
	.scene :global(.w2) {
		animation-duration: 17s;
		animation-delay: -9s;
	}
	.scene :global(.red) {
		fill: #ff5c5c;
		animation: blink 2.6s ease-in-out infinite;
	}
	.scene :global(.tw) {
		animation: glow 5s ease-in-out infinite;
	}
	.scene :global(.t1) {
		animation-delay: -2s;
		animation-duration: 7s;
	}
	.scene :global(.t2) {
		animation-delay: -4s;
		animation-duration: 6s;
	}
	@keyframes glow {
		50% {
			opacity: 0.25;
		}
	}
	@keyframes blink {
		0%,
		60% {
			opacity: 1;
		}
		80%,
		100% {
			opacity: 0.1;
		}
	}
	.road {
		position: absolute;
		inset: auto 0 0;
		height: 3.5%;
		background: #04060f;
	}
	.car {
		position: absolute;
		left: 0;
		top: 35%;
		width: 3.4cqw;
		height: 22%;
		min-height: 2px;
		border-radius: 2px;
		background: #ffe9b0;
		box-shadow: 0 0 8px 2px rgb(255 220 150 / 0.55);
		animation: drive calc((16s + var(--n) * 7s) / var(--k)) linear infinite;
		animation-delay: calc(var(--n) * -6s);
	}
	.car:nth-child(2) {
		background: #ff6a5c;
		box-shadow: 0 0 8px 2px rgb(255 90 80 / 0.5);
		animation-direction: reverse;
	}
	@keyframes drive {
		from {
			transform: translateX(-8cqw);
		}
		to {
			transform: translateX(108cqw);
		}
	}

	/* bright forest */
	.forest {
		background: linear-gradient(#78c3f0, #c9e9f5 58%, #f3f2d2);
	}
	.sun {
		position: absolute;
		top: 6%;
		right: 12%;
		width: 16cqmin;
		aspect-ratio: 1;
	}
	.sun svg {
		position: absolute;
		inset: 0;
		fill: rgb(255 236 150 / 0.55);
		animation: spin calc(120s / var(--k)) linear infinite;
	}
	.sun i {
		position: absolute;
		inset: 26%;
		border-radius: 50%;
		background: #fff3b0;
		box-shadow: 0 0 6cqmin 2cqmin rgb(255 240 160 / 0.6);
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	.forest .clouds {
		top: 4%;
		height: 26%;
		--d: 200s;
		opacity: 0.85;
	}
	.forest .clouds :global(ellipse) {
		fill: #fff;
	}
	.forest .far {
		bottom: 22%;
		height: 38%;
		--d: 170s;
	}
	.forest .mid {
		bottom: 9%;
		height: 46%;
		--d: 110s;
	}
	.forest .near {
		bottom: 0;
		height: 42%;
		--d: 70s;
	}
	.leaf {
		position: absolute;
		top: -4%;
		left: calc(var(--i) * 17% + 4%);
		width: 9px;
		height: 5px;
		border-radius: 100% 0;
		background: #e2b341;
		opacity: 0.85;
		animation: fall calc((18s + var(--i) * 3s) / var(--k)) linear infinite;
		animation-delay: calc(var(--i) * -4s);
	}
	@keyframes fall {
		to {
			transform: translate(7cqw, 108cqh) rotate(540deg);
		}
	}

	/* sunset beach */
	.beach {
		background: linear-gradient(#2a1a4e, #7d3a72 30%, #e4566c 46%, #ff9a4d 56%, #ffd27a 59%);
	}
	.sunset {
		position: absolute;
		left: 70%;
		bottom: calc(41% - 7cqmin);
		width: 14cqmin;
		aspect-ratio: 1;
		translate: -50% 0;
		border-radius: 50%;
		background: #ffe9a8;
		box-shadow: 0 0 9cqmin 3cqmin rgb(255 160 90 / 0.55);
	}
	.sea {
		position: absolute;
		inset: auto 0 0;
		height: 41%;
		background: linear-gradient(#d0586a, #7a3270 30%, #2c1752);
	}
	.glint {
		position: absolute;
		left: 70%;
		bottom: 30%;
		width: 16cqw;
		height: 11%;
		translate: -50% 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: space-between;
	}
	.glint i {
		display: block;
		height: 2px;
		width: calc(30% + var(--i) * 8%);
		border-radius: 2px;
		background: rgb(255 222 150 / 0.8);
		animation: shimmer calc(2.6s / var(--k)) ease-in-out infinite alternate;
		animation-delay: calc(var(--i) * -0.4s);
	}
	@keyframes shimmer {
		from {
			opacity: 0.2;
			transform: scaleX(0.6);
		}
		to {
			opacity: 0.9;
			transform: scaleX(1);
		}
	}
	.beach .w0 {
		bottom: 36%;
		height: 7%;
		--d: 80s;
	}
	.beach .w1 {
		bottom: 23%;
		height: 10%;
		--d: 52s;
	}
	.beach .w2 {
		bottom: 9%;
		height: 14%;
		--d: 34s;
	}
	.sand {
		position: absolute;
		left: -10%;
		bottom: 0;
		width: 120%;
		height: 11%;
		border-radius: 50% 50% 0 0 / 100% 100% 0 0;
		background: #1d0f2a;
	}
	.palm {
		position: absolute;
		bottom: 4%;
		width: 20cqmin;
		transform-origin: 40% 100%;
		animation: sway calc(9s / var(--k)) ease-in-out infinite alternate;
	}
	.palm.l {
		left: 3%;
	}
	.palm.r {
		right: 3%;
		scale: -0.85 0.85;
		animation-delay: -4s;
	}
	@keyframes sway {
		from {
			transform: rotate(-1.5deg);
		}
		to {
			transform: rotate(1.5deg);
		}
	}

	/* birds and gulls */
	.flock {
		position: absolute;
		top: 16%;
		left: 0;
		color: #2c3a4a;
		animation: fly calc(46s / var(--k)) linear infinite;
		animation-delay: -12s;
	}
	.beach .flock {
		top: 22%;
		color: #3a1d3e;
	}
	.bird {
		position: absolute;
		left: calc(var(--i) * 34px);
		top: calc(var(--i) * 9px);
		animation: bob calc(2.4s / var(--k)) ease-in-out infinite alternate;
		animation-delay: calc(var(--i) * -0.7s);
	}
	@keyframes fly {
		from {
			transform: translateX(-12cqw);
		}
		to {
			transform: translateX(110cqw);
		}
	}
	@keyframes bob {
		to {
			transform: translateY(6px);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.scene :global(*) {
			animation: none !important;
		}
	}
</style>
