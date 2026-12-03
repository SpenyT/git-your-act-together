<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import Sections from './Sections.svelte';
	import LanguagePicker from '#lib/components/LanguagePicker.svelte';
	import { anchors } from '#lib/reveal.js';
	// Landing page for signed-out visitors (the (app) guard sends a bare "/" here).
	// The demo on the right is a looping illustration with sample data, not the live planner.

	// The fixed-size 3D stage scales down to the width of its column. CSS does it (see .frame), so the
	// first paint is already the right size; this is only for browsers that can't divide lengths there.
	const STAGE_W = 640;
	function fit(node: HTMLElement) {
		if (CSS.supports('opacity', 'calc(1px / 1px)')) return;
		const ro = new ResizeObserver(([e]) => node.style.setProperty('--fit', String(Math.min(1, e.contentRect.width / STAGE_W))));
		ro.observe(node);
		return { destroy: () => ro.disconnect() };
	}

	// Structured data for search results: the app itself, and the FAQ section's questions.
	const faq = [
		[m.faq_free_q(), m.faq_free_a()],
		[m.faq_students_q(), m.faq_students_a()],
		[m.faq_ai_q(), m.faq_ai_a()],
		[m.faq_read_q(), m.faq_read_a()],
		[m.faq_cal_q(), m.faq_cal_a()],
		[m.faq_behind_q(), m.faq_behind_a()],
		[m.faq_phone_q(), m.faq_phone_a()]
	];
	const structuredData = JSON.stringify([
		{
			'@context': 'https://schema.org',
			'@type': 'WebApplication',
			name: m.common_app_name(),
			url: 'https://www.gityouracttogether.com/',
			description: m.land_description(),
			applicationCategory: 'ProductivityApplication',
			operatingSystem: 'Any (web browser)',
			offers: { '@type': 'Offer', price: '0', priceCurrency: 'CAD' }
		},
		{
			'@context': 'https://schema.org',
			'@type': 'FAQPage',
			mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }))
		}
	]).replace(/</g, '\\u003c');

	// The scroll cue is still until you reach for it: hover nudges the arrow, a click drips it once.
	let drip = $state(false);
	function nudge() {
		drip = true;
		setTimeout(() => (drip = false), 600);
	}

	const swatch = { blue: '#6e8bff', pink: '#f08bd0', cyan: '#5fd4e0', amber: '#f5b54a' };
</script>

<svelte:head>
	<title>{m.land_title()}</title>
	<meta name="description" content={m.land_description()} />
	<link rel="canonical" href="https://www.gityouracttogether.com/welcome" />
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- our own JSON, with < escaped -->
	{@html `<script type="application/ld+json">${structuredData}</script>`}
</svelte:head>

<div class="page" use:anchors>
	<nav class="wrap top">
		<a class="brand" href="/welcome">
			<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="7" /><path d="M6.5 12.5l3.5 3.5 7.5-8" /></svg>
			{m.common_app_name()}
		</a>
		<div class="links">
			<a href="#how">{m.land_nav_how()}</a>
			<a href="#features">{m.land_nav_features()}</a>
			<a href="#privacy">{m.land_nav_privacy()}</a>
			<a href="#faq">{m.land_nav_faq()}</a>
		</div>
		<span class="lang"><LanguagePicker compact /></span>
		<a class="btn btn-ghost signin" href="/login">{m.common_sign_in()}</a>
	</nav>

	<main class="wrap hero">
		<section class="copy">
			<h1>{m.land_h1()} <em>{m.land_h1_em()}</em></h1>
			<p class="lede">{m.land_lede()}</p>
			<div class="cta">
				<a class="btn btn-primary go" href="/login">{m.land_cta()}</a>
				<span class="fine">{m.land_cta_fine()}</span>
			</div>

			<div class="log mono" aria-hidden="true">
				<div class="lh">{m.demo_history()}</div>
				<!-- Three rows show. Before the commit the list sits one row up (the oldest entry is in view);
				     on Commit the new entry slides in at the top and pushes the oldest out the bottom. -->
				<div class="rows">
					<div class="list">
						<div class="c new"><span class="sha">a41f2c0</span><span class="msg">{m.demo_log_add_report()}</span><span class="dd">{m.demo_log_add_report_d()}</span></div>
						<div class="c"><span class="sha">3c9d5e1</span><span class="msg">{m.demo_log_add_midterm()}</span><span class="dd">{m.demo_log_fits()}</span></div>
						<div class="c"><span class="sha">0f88a12</span><span class="msg">{m.demo_log_set_hours()}</span><span class="dd dim">{m.demo_log_limit()}</span></div>
						<div class="c"><span class="sha">7be03d4</span><span class="msg">{m.demo_log_add_older()}</span><span class="dd">{m.demo_log_fits()}</span></div>
					</div>
				</div>
			</div>
		</section>

		<div
			class="demo mono"
			role="img"
			aria-label={m.land_demo_label()}
		>
			<div class="commit">
				<div class="field"><span class="ty" style:--n={m.demo_typed().length}>{m.demo_typed()}</span></div>
				<span class="press">{m.demo_commit()}</span>
			</div>

			<div class="frame" use:fit>
				<div class="scene">
					<div class="stack">
						<div class="pl p1">
							<span class="t">{m.nav_timeline()}</span>
							<div class="tl">
								<div class="today"></div>
								<div class="ln" style="top:24px">
									<span style:color={swatch.blue}>{m.demo_midterm()}</span><i class="d" style="left:28%" style:background={swatch.blue}></i><i
										class="d"
										style="left:36%"
										style:background={swatch.blue}
									></i><span class="rg" style="left:44%" style:border-color={swatch.blue}></span>
								</div>
								<div class="ln newln" style="top:162px">
									<span style:color={swatch.pink}>{m.demo_report()}</span>
									{#each [30, 38, 46, 54] as x (x)}<i class="d" style="left:{x}%" style:background={swatch.pink}></i>{/each}
									<span class="rg" style="left:62%" style:border-color={swatch.pink}></span>
								</div>
								<div class="ln" style="top:70px">
									<span style:color={swatch.amber}>{m.demo_portfolio()}</span><i class="d" style="left:58%" style:background={swatch.amber}></i><i
										class="d"
										style="left:68%"
										style:background={swatch.amber}
									></i><span class="rg" style="left:80%" style:border-color={swatch.amber}></span>
								</div>
								<div class="ln" style="top:116px">
									<span style:color={swatch.cyan}>{m.demo_reading()}</span><i class="d" style="left:28%" style:background={swatch.cyan}></i><span
										class="rg"
										style="left:36%"
										style:border-color={swatch.cyan}
									></span>
								</div>
							</div>
						</div>

						<div class="pl p2">
							<span class="t">{m.nav_calendar()}</span>
							<div class="mo">
								{#each [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28] as d, i (d)}
									<div class="cell" class:off={i % 7 > 4} class:tgt={d === 19}>
										{d}
										{#if d <= 10}<i style:background={swatch.blue} style:width="{90 - d * 3}%"></i>{/if}
										{#if d === 11}<i style:background={swatch.cyan} style="width:40%"></i>{/if}
										{#if d >= 15 && d <= 18}<i class="rain" style:background={swatch.pink} style:width="{60 + (d % 3) * 10}%" style:animation-delay="{(d - 15) * 0.1}s"></i>{/if}
										{#if d === 18 || d === 22 || d === 23}<i style:background={swatch.amber} style:width="{d === 18 ? 40 : 65}%"></i>{/if}
									</div>
								{/each}
							</div>
						</div>

						<div class="pl p3">
							<span class="t now">{m.demo_this_week()}</span>
							<div class="bars">
								{#each [[swatch.blue, 34], [swatch.blue, 40], [swatch.cyan, 26], [swatch.amber, 24]] as [color, h], i (i)}
									<div class="col">
										<i style:background={color} style:height="{h}%"></i><i class="up" style:background={swatch.pink} style:height="22%" style:animation-delay="{i * 0.1}s"></i>
									</div>
								{/each}
								<div class="col"><i class="due" style:background={swatch.pink} style="height:6%"></i></div>
								<div class="col off"></div>
								<div class="col off"></div>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>

		<a class="cue" class:drip href="#how" aria-label={m.land_scroll()} title={m.land_scroll()} onclick={nudge}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
		</a>
	</main>

	<Sections />

	<footer class="wrap foot">
		<span>{m.common_app_name()}</span>
		<a href="/privacy">{m.common_privacy_policy()}</a>
		<a href="/terms">{m.common_terms()}</a>
	</footer>
</div>

<style>
	.page {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		background: var(--bg);
		overflow-x: clip;
	}
	.wrap {
		width: 100%;
		max-width: 1240px;
		margin: 0 auto;
		padding: 0 40px;
		box-sizing: border-box;
	}
	.mono {
		font-family: ui-monospace, monospace;
		font-variant-numeric: tabular-nums;
	}

	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-top: 20px;
		padding-bottom: 20px;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		font-weight: 600;
		color: var(--text);
		text-decoration: none;
	}
	.links {
		display: flex;
		gap: 28px;
		margin-left: auto;
		margin-right: 28px;
		font-size: 14px;
	}
	.links a {
		color: var(--muted);
		text-decoration: none;
	}
	.links a:hover {
		color: var(--text);
	}
	.signin {
		border: 1px solid var(--line-strong);
	}
	.lang {
		margin-right: 8px;
	}
	.brand svg {
		width: 24px;
		height: 24px;
	}
	.brand rect {
		fill: var(--accent);
	}
	.brand path {
		fill: none;
		stroke: var(--on-accent);
		stroke-width: 2.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	/* two balanced columns, centred on each other */
	.hero {
		min-height: calc(100svh - 80px);
		position: relative;
		box-sizing: border-box;
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
		gap: 56px;
		align-items: center;
		padding-top: 24px;
		padding-bottom: 56px;
	}
	/* a round scroll cue in the hero's bottom padding: the arrow drips down and starts over */
	.cue {
		position: absolute;
		bottom: 6px;
		left: 50%;
		translate: -50% 0;
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		overflow: hidden;
		border: 1px solid var(--line-strong);
		border-radius: 50%;
		color: var(--muted);
		transition:
			color 0.15s ease-out,
			border-color 0.15s ease-out,
			background-color 0.15s ease-out;
	}
	.cue:hover {
		color: var(--accent-text);
		border-color: var(--accent-text);
		background: var(--accent-wash);
	}
	.cue:focus-visible {
		outline: 2px solid var(--accent-text);
		outline-offset: 3px;
	}
	.cue svg {
		width: 18px;
		height: 18px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.cue svg {
		transition: transform 0.25s var(--ease-out-expo);
	}
	.cue:hover svg {
		transform: translateY(3px);
	}
	@media (prefers-reduced-motion: no-preference) {
		.cue.drip svg {
			animation: drip 0.55s var(--ease-out-expo);
		}
	}
	@keyframes drip {
		45% {
			opacity: 0;
			transform: translateY(14px);
		}
		46% {
			opacity: 0;
			transform: translateY(-14px);
		}
	}
	h1 {
		margin: 0;
		font-size: clamp(40px, 5.2vw, 62px);
		line-height: 1;
		letter-spacing: -0.045em;
		font-weight: 650;
		text-wrap: balance;
	}
	h1 em {
		font-style: normal;
		color: var(--accent-text);
	}
	.lede {
		margin: 20px 0 26px;
		max-width: 48ch;
		font-size: 17px;
		line-height: 1.55;
		color: var(--muted);
	}
	.cta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px 14px;
	}
	.go {
		height: 44px;
		padding: 0 20px;
		font-size: 15px;
	}
	.fine {
		font-size: 13px;
		color: var(--faint);
	}

	.log {
		margin-top: 36px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: var(--surface);
		font-size: 12.5px;
		overflow: hidden;
	}
	.lh {
		padding: 10px 14px;
		border-bottom: 1px solid var(--line);
		color: var(--faint);
	}
	/* a fixed three-row window onto a four-row list, so the card never changes height */
	.rows {
		--row: 38px;
		height: calc(var(--row) * 3 - 1px); /* the last visible row's separator falls outside */
		overflow: hidden;
	}
	.c {
		display: flex;
		align-items: center;
		gap: 10px;
		height: var(--row);
		padding: 0 14px;
		box-sizing: border-box;
		border-bottom: 1px solid var(--line);
		white-space: nowrap;
	}
	.msg {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.sha,
	.dd {
		color: var(--accent-text);
	}
	.dd {
		margin-left: auto;
		flex: none;
	}
	.dim {
		color: var(--faint);
	}
	.c.new {
		background: var(--accent-wash);
	}

	/* demo: commit field on top, the 3D stack under it */
	.demo {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: 24px;
		min-width: 0;
		container-type: inline-size; /* .frame scales to this width */
	}
	.commit {
		position: relative;
		z-index: 2;
		display: flex;
		gap: 8px;
		padding: 12px;
		border: 1px solid var(--line-strong);
		border-radius: 12px;
		background: var(--surface);
		box-shadow: var(--shadow-pop);
		font-size: 13px;
	}
	.field {
		flex: 1;
		min-width: 0;
		height: 36px;
		display: flex;
		align-items: center;
		padding: 0 12px;
		border: 1px solid var(--line-strong);
		border-radius: 8px;
		background: var(--bg);
		overflow: hidden;
	}
	.ty {
		white-space: nowrap;
		overflow: hidden;
		border-right: 2px solid var(--accent-text);
	}
	.press {
		display: grid;
		place-items: center;
		padding: 0 16px;
		border-radius: 8px;
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
	}

	.frame {
		--s: var(--fit, 1);
		position: relative;
		height: calc(600px * var(--s));
	}
	@supports (opacity: calc(1px / 1px)) {
		.frame {
			--s: min(1, calc(100cqw / 640px));
		}
	}
	.scene {
		position: absolute;
		left: 0;
		top: 0;
		width: 640px;
		height: 600px;
		transform: scale(var(--s));
		transform-origin: 0 0;
		perspective: 2400px;
	}
	.stack {
		position: absolute;
		inset: 0;
		transform-style: preserve-3d;
		transform: rotateX(56deg) rotateZ(-34deg);
		/* The tilted panels sit right of their own box's center; this pulls them under the commit bar.
		   Their offset shrinks as the stack turns, so @keyframes turn moves this to match. */
		translate: -84px 0;
	}
	.pl {
		position: absolute;
		left: 10px;
		top: 410px;
		width: 500px;
		height: 226px;
		box-sizing: border-box;
		padding: 14px;
		border: 1px solid var(--line-strong);
		border-radius: 14px;
		background: color-mix(in srgb, var(--surface) 96%, transparent);
		transform-style: preserve-3d;
	}
	.p2 {
		transform: translateZ(215px);
	}
	.p3 {
		transform: translateZ(397px);
		border-color: color-mix(in srgb, var(--accent-fill) 55%, transparent);
	}
	.t {
		position: absolute;
		left: 14px;
		top: -28px;
		font-size: 14px;
		font-weight: 500;
		color: var(--faint);
	}
	.t.now {
		color: var(--accent-text);
	}

	.bars {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 8px;
		height: 100%;
	}
	.col {
		display: flex;
		flex-direction: column-reverse;
		gap: 3px;
	}
	.col i,
	.cell i {
		display: block;
		border-radius: 4px;
	}
	.col i {
		transform-origin: bottom;
	}
	.off {
		background: var(--hatch-faint);
		border-radius: 4px;
		opacity: 0.5;
	}
	.due {
		outline: 2px solid #f08bd0;
		outline-offset: 2px;
	}

	.mo {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 5px;
		height: 100%;
	}
	.cell {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 4px;
		border: 1px solid var(--line);
		border-radius: 6px;
		font-size: 9.5px;
		color: var(--muted);
	}
	.cell i {
		height: 6px;
		border-radius: 2px;
		transform-origin: left;
	}
	.cell.off {
		opacity: 1;
		border-radius: 6px;
	}
	.cell.tgt {
		border-color: #f08bd0;
		background: rgb(240 139 208 / 0.08);
	}

	.tl {
		position: relative;
		height: 100%;
	}
	.today {
		position: absolute;
		top: 8px;
		bottom: 8px;
		left: 24%;
		width: 2px;
		background: var(--accent-fill);
	}
	.ln {
		position: absolute;
		left: 0;
		right: 0;
		height: 46px;
		border-top: 1px solid var(--line);
	}
	.ln > span:first-child {
		position: absolute;
		left: 4px;
		top: 17px;
		font-size: 11px;
	}
	.d {
		position: absolute;
		top: 18px;
		width: 10px;
		height: 10px;
		border-radius: 50%;
	}
	.rg {
		position: absolute;
		top: 12px;
		width: 22px;
		height: 22px;
		box-sizing: border-box;
		border-radius: 50%;
		border: 3px solid;
		background: var(--surface);
	}

	.foot {
		display: flex;
		gap: 20px;
		padding-top: 20px;
		padding-bottom: 28px;
		border-top: 1px solid var(--line);
		font-size: 13px;
		color: var(--faint);
	}
	.foot span {
		margin-right: auto;
	}
	.foot a {
		color: inherit;
	}
	.foot a:hover {
		color: var(--text);
	}

	/* One looping moment: type → commit → the work rains into every view. Without motion,
	   everything above already shows the finished state. */
	@media (prefers-reduced-motion: no-preference) {
		.stack {
			animation: turn 16s ease-in-out infinite alternate;
		}
		.ty {
			animation: type 10s steps(var(--n, 27)) infinite;
		}
		.press {
			animation: press 10s infinite;
		}
		.list {
			animation: push 10s infinite;
		}
		.c.new {
			animation: logrow 10s var(--ease-out-expo) infinite;
		}
		.up {
			animation: up 10s var(--ease-out-expo) infinite;
		}
		.rain {
			animation: rain 10s var(--ease-out-expo) infinite;
		}
		.cell.tgt {
			animation: tgt 10s infinite;
		}
		.newln {
			animation: newln 10s var(--ease-out-expo) infinite;
		}
	}
	@keyframes turn {
		to {
			transform: rotateX(56deg) rotateZ(-28deg);
			translate: -56px 0;
		}
	}
	@keyframes type {
		0% {
			max-width: 0;
		}
		18%,
		100% {
			max-width: calc(var(--n, 27) * 1ch);
		}
	}
	@keyframes press {
		0%,
		19%,
		24%,
		100% {
			transform: none;
		}
		21% {
			transform: scale(0.93);
		}
	}
	/* Press Commit (about 22% into the loop): the list drops one row, so the new entry slides in at
	   the top and the oldest leaves at the bottom; near the end it lifts back for the next lap. */
	@keyframes push {
		0%,
		21% {
			transform: translateY(calc(var(--row) * -1));
			animation-timing-function: var(--ease-out-expo);
		}
		30%,
		93% {
			transform: none;
			animation-timing-function: cubic-bezier(0.65, 0, 0.35, 1);
		}
		100% {
			transform: translateY(calc(var(--row) * -1));
		}
	}
	/* the new entry's highlight arrives with it */
	@keyframes logrow {
		0%,
		22% {
			background-color: transparent;
		}
		30%,
		93% {
			background-color: var(--accent-wash);
		}
		100% {
			background-color: transparent;
		}
	}
	@keyframes up {
		0%,
		30% {
			transform: scaleY(0);
		}
		44%,
		94% {
			transform: none;
		}
		100% {
			transform: scaleY(0);
		}
	}
	@keyframes rain {
		0%,
		34% {
			opacity: 0;
			transform: scaleX(0);
		}
		46%,
		94% {
			opacity: 1;
			transform: none;
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes tgt {
		0%,
		26%,
		100% {
			border-color: var(--line);
			background: transparent;
		}
		32%,
		94% {
			border-color: #f08bd0;
			background: rgb(240 139 208 / 0.08);
		}
	}
	@keyframes newln {
		0%,
		40% {
			opacity: 0;
			transform: translateX(-30px);
		}
		52%,
		94% {
			opacity: 1;
			transform: none;
		}
		100% {
			opacity: 0;
		}
	}

	@media (max-width: 900px) {
		.wrap {
			padding: 0 16px;
		}
		.cue {
			display: none;
		}
		.hero {
			grid-template-columns: minmax(0, 1fr);
			gap: 32px;
			padding-top: 16px;
		}
		.foot {
			flex-wrap: wrap;
		}
		.links {
			display: none;
		}
		.lang {
			margin-left: auto;
		}
		.hero {
			min-height: 0;
		}
	}
</style>
