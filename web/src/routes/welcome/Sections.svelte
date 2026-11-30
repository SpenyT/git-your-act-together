<script lang="ts">
	// Everything below the landing hero. Visuals are looping illustrations with sample data.
	// Privacy claims here must match /privacy and the security setup (see DEPLOY.md): keep them in sync.
	import Icon, { type IconName } from '#lib/components/Icon.svelte';

	const sw = { blue: '#6e8bff', pink: '#f08bd0', cyan: '#5fd4e0', amber: '#f5b54a', green: '#3dd68c' };

	const more: { icon: IconName; title: string; text: string }[] = [
		{ icon: 'today', title: 'Today, Calendar, Timeline', text: 'The same plan as a short list, a month, or a route to each deadline.' },
		{ icon: 'check', title: 'Live on every device', text: 'Tick something off on your phone; your laptop updates in the same second.' },
		{ icon: 'calendar', title: 'Export to your calendar', text: 'Send planned sessions and deadlines to Google, Apple or Outlook Calendar.' },
		{ icon: 'pin', title: 'Days off and lighter days', text: 'Set hours per weekday, then make any single day lighter or free.' },
		{ icon: 'plus', title: 'Any kind of deadline', text: 'Exams, assignments, readings, client work, side projects. If it has a due date, it fits.' },
		{ icon: 'moon', title: 'Light and dark', text: 'Follows your device, or pick one. Readable either way.' }
	];

	const faq = [
		{ q: 'Is it really free?', a: 'Yes. There are no ads and no paid plan. Sign in with Google or an email link and start.' },
		{ q: 'Is it only for students?', a: 'No. It was built around courses and exams, but anything with a due date and a rough number of hours works: work projects, applications, side projects.' },
		{
			q: 'What does the AI import see?',
			a: 'You paste your syllabus or timetable into an AI chat you choose, under that service’s own terms. This app only receives the reply you paste back, and saves only what you choose to add.'
		},
		{ q: 'Do I have to connect my calendar?', a: 'No, it’s optional. If you do, only the number of busy minutes per day is kept, so your plan works around them. Event titles, times and places are never stored.' },
		{ q: 'What happens when I fall behind?', a: 'Log what you actually did. The plan spreads what’s left across the days you still have, and if it can’t fit, it tells you by how much and what would fix it.' },
		{ q: 'Does it work on my phone?', a: 'Yes, in any modern browser. Set things up on a laptop, then open it on your phone each day. Changes sync live between them.' }
	];
</script>

<!-- How it works -->
<section class="wrap block" id="how">
	<h2>Three steps, then just do today.</h2>
	<ol class="steps">
		<li>
			<div class="vis mono" aria-hidden="true">
				<div class="mini-in"><span class="ty2">Midterm 2 · 9h · Wed 10</span></div>
				<div class="chips"><span>exam</span><span>hard</span><span>Wed 10</span></div>
			</div>
			<h3><span class="n">1</span>Add what’s due</h3>
			<p>A title, a due date, roughly how long it takes. Or paste a whole syllabus at once.</p>
		</li>
		<li>
			<div class="vis mono" aria-hidden="true">
				<div class="hours">
					{#each ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as d, i (i)}
						<div class:off={i > 4}><i style:height={i > 4 ? '0%' : `${[70, 70, 55, 70, 40][i]}%`}></i><span>{d}</span></div>
					{/each}
				</div>
			</div>
			<h3><span class="n">2</span>Set your hours</h3>
			<p>How long you can work each weekday, and which days stay free. The plan never goes over.</p>
		</li>
		<li>
			<div class="vis mono" aria-hidden="true">
				<div class="today">
					<div class="tr done"><b></b>Problem set 4<em>1h 10m</em></div>
					<div class="tr tick"><b></b>Draft report<em>1h</em></div>
					<div class="tr"><b></b>Read ch. 7–8<em>35m</em></div>
				</div>
			</div>
			<h3><span class="n">3</span>Do today’s list</h3>
			<p>Open it, do the short list, tick it off. Everything ahead re-plans around what you did.</p>
		</li>
	</ol>
</section>

<!-- Feature rows -->
<section class="wrap block feats" id="features">
	<article class="feat">
		<div class="txt">
			<h2>Warned early. <em>In hours, not vibes.</em></h2>
			<p>
				When a deadline can’t fit before it’s due, you hear about it the moment it happens, with exactly how short you are and how to fix it: more time
				on a day, a smaller estimate, or moving something else.
			</p>
		</div>
		<div class="panel mono" aria-hidden="true">
			<div class="alert">
				<div class="bad">Lab 3: 1h 45m won’t fit before Tue 16<span class="fix">+1h on Mon</span></div>
				<div class="good">All on track. Every deadline fits.</div>
			</div>
			<div class="wkb">
				{#each [[46, sw.blue, 30, sw.green], [40, sw.pink, 34, sw.green], [36, sw.blue, 38, sw.amber], [48, sw.pink, 26, sw.cyan], [38, sw.amber, 40, sw.green]] as [a, ca, b, cb], i (i)}
					<div class="wcol">
						<i style:height="{a}%" style:background={ca}></i><i style:height="{b}%" style:background={cb} class:grow={i === 0}></i>
						{#if i === 4}<i class="over"></i>{/if}
					</div>
				{/each}
				<div class="wcol offday"></div>
				<div class="wcol offday"></div>
				<span class="limit">your 2h 30m</span>
			</div>
		</div>
	</article>

	<article class="feat flip">
		<div class="txt">
			<h2>Move anything. <em>The rest follows.</em></h2>
			<p>
				Busy Thursday? Drag a session to Saturday and it stays pinned there. Everything else re-plans around it instantly, still under your hours and
				still on time.
			</p>
		</div>
		<div class="panel mono" aria-hidden="true">
			<div class="days">
				{#each ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as d, i (d)}
					<div class="day">
						<span class="dn">{d}</span>
						{#if i < 3}<span class="s" style:--c={sw.blue}>Midterm</span>{/if}
						{#if i === 3}<span class="s leave" style:--c={sw.pink}>Report</span>{/if}
						{#if i === 4}<span class="s" style:--c={sw.amber}>Portfolio</span>{/if}
						{#if i === 5}<span class="s land" style:--c={sw.pink}>Report · pinned</span>{/if}
						{#if i === 2}<span class="s grow2" style:--c={sw.cyan}>Ch. 7–8</span>{/if}
					</div>
				{/each}
				<span class="s ghost" style:--c={sw.pink}>Report</span>
				<svg class="cursor" viewBox="0 0 24 24"><path d="M4 2l16 9-7 2-3 7z" /></svg>
			</div>
			<div class="toast">Re-planned. <b>All 4 deadlines still fit.</b></div>
		</div>
	</article>

	<article class="feat">
		<div class="txt">
			<h2>Then <em>git on it.</em></h2>
			<p>
				Hit start on today’s next task. A focus timer runs in rounds with breaks, logs the time when a round ends, and the rest of your plan shrinks to
				match. Start it on your laptop, check it on your phone.
			</p>
		</div>
		<div class="panel mono timer" aria-hidden="true">
			<div class="tring">
				<svg viewBox="0 0 200 200"><circle class="trk" cx="100" cy="100" r="88" /><circle class="arc" cx="100" cy="100" r="88" /></svg>
				<div class="mid"><span>FOCUS · 2 OF 4</span><b>24:13</b><small>Draft report</small></div>
			</div>
			<div class="tlog">
				<div class="lrow new"><span class="sha">d71c0b2</span>log: Draft report<span class="dd">+25m</span></div>
				<div class="lrow"><span class="sha">5e2a1c9</span>log: Problem set 4<span class="dd">done</span></div>
				<div class="meter"><i></i></div>
			</div>
		</div>
	</article>

	<article class="feat flip">
		<div class="txt">
			<h2>Bring what <em>you already have.</em></h2>
			<p>
				Paste a syllabus or brief into any AI chat with our prompt and every due date comes back ready to add. Import a class timetable from a
				screenshot, or subscribe to a calendar: that busy time comes off your hours automatically.
			</p>
		</div>
		<div class="panel mono import">
			<div class="doc" aria-hidden="true">
				<b>MATH 204 · Course outline</b>
				{#each [['Problem set 3', 'Sep 19'], ['Quiz 2', 'Sep 26'], ['Midterm exam', 'Oct 8'], ['Problem set 4', 'Oct 17']] as [t, d], i (t)}
					<div class="dr"><span>{t}</span><mark style:animation-delay="{i * 0.35}s">{d}</mark></div>
				{/each}
			</div>
			<div class="got" aria-hidden="true">
				<span class="gl">Imported</span>
				{#each ['Problem set 3', 'Quiz 2', 'Midterm exam', 'Problem set 4'] as t, i (t)}
					<div class="gi" style:animation-delay="{0.6 + i * 0.35}s"><i style:background={[sw.blue, sw.cyan, sw.amber, sw.blue][i]}></i>{t}</div>
				{/each}
				<span class="busy">+ classes: 9h busy each week, planned around</span>
			</div>
		</div>
	</article>
</section>

<!-- Everything else -->
<section class="wrap block">
	<h2 class="center">And the rest of the details.</h2>
	<ul class="more">
		{#each more as m (m.title)}
			<li>
				<span class="ic"><Icon name={m.icon} size={18} /></span>
				<div><b>{m.title}</b><p>{m.text}</p></div>
			</li>
		{/each}
	</ul>
</section>

<!-- Privacy & security -->
<section class="privacy" id="privacy">
	<div class="wrap pgrid">
		<div class="ptxt">
			<h2>Your plan is yours. <em>Nobody else’s.</em></h2>
			<p class="plede">It keeps as little about you as it can, and protects what it keeps.</p>
			<ul class="pl">
				<li>
					<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
					<div><b>Encrypted in transit and at rest</b>Everything travels over HTTPS, and the database encrypts what it stores.</div>
				</li>
				<li>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z" /><path d="M9 12l2 2 4-4" /></svg>
					<div><b>Only you can read it</b>The database itself enforces that each account can read and change only its own data.</div>
				</li>
				<li>
					<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="15" rx="2.5" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
					<div>
						<b>Calendars stay private</b>Subscription links are sealed with AES-256-GCM. Only busy minutes per day are kept, never event titles, times or
						places.
					</div>
				</li>
				<li>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7l8 6 8-6" /><rect x="3" y="5" width="18" height="14" rx="2.5" /></svg>
					<div><b>No passwords to leak</b>Sign in with a one-time email link or Google. There’s no password stored anywhere.</div>
				</li>
				<li>
					<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></svg>
					<div><b>No ads, no tracking cookies</b>Your data is never sold or shared for advertising. Visits are counted without cookies.</div>
				</li>
				<li>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></svg>
					<div><b>Delete everything, instantly</b>Settings → Delete account removes your account and all of its data right away. Stored in Canada.</div>
				</li>
			</ul>
			<a class="plink" href="/privacy">Read the privacy policy <Icon name="arrow" size={14} /></a>
		</div>
		<div class="vault mono" aria-hidden="true">
			<div class="vh">what’s stored for a calendar subscription</div>
			<div class="vr"><span>name</span><span>Work shifts</span></div>
			<div class="vr"><span>address</span><span class="sealed">sealed · AES-256-GCM</span></div>
			<div class="vr"><span>Mon 8</span><span>240 busy min</span></div>
			<div class="vr"><span>Tue 9</span><span>0 busy min</span></div>
			<div class="vr"><span>Wed 10</span><span>180 busy min</span></div>
			<div class="vh">never stored</div>
			<div class="vr no"><span>event titles</span><span>—</span></div>
			<div class="vr no"><span>times, places, details</span><span>—</span></div>
		</div>
	</div>
</section>

<!-- FAQ -->
<section class="wrap block narrow" id="faq">
	<h2 class="center">Questions</h2>
	<div class="faq">
		{#each faq as f (f.q)}
			<details>
				<summary>{f.q}<Icon name="plus" size={16} /></summary>
				<p>{f.a}</p>
			</details>
		{/each}
	</div>
</section>

<!-- Close -->
<section class="wrap close">
	<h2>Get your <em>week</em> back.</h2>
	<p>Add your first deadline in under a minute.</p>
	<a class="btn btn-primary go" href="/login">Start planning, free</a>
</section>

<style>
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
	.block {
		padding-top: 120px;
	}
	.narrow {
		max-width: 820px;
	}
	h2 {
		margin: 0;
		font-size: clamp(30px, 3.6vw, 44px);
		line-height: 1.05;
		letter-spacing: -0.04em;
		font-weight: 650;
		text-wrap: balance;
	}
	h2 em {
		font-style: normal;
		color: var(--accent-text);
	}
	.center {
		text-align: center;
	}
	h3 {
		margin: 18px 0 6px;
		font-size: 18px;
		letter-spacing: -0.02em;
		font-weight: 600;
		display: flex;
		align-items: center;
		gap: 10px;
	}
	p {
		margin: 0;
		color: var(--muted);
		line-height: 1.55;
	}

	/* ---- how it works ---- */
	.steps {
		list-style: none;
		margin: 48px 0 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 28px;
	}
	.steps p {
		font-size: 15px;
		max-width: 34ch;
	}
	.n {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border-radius: 7px;
		background: var(--raised);
		border: 1px solid var(--line-strong);
		font-size: 12.5px;
		font-variant-numeric: tabular-nums;
	}
	.vis {
		height: 150px;
		box-sizing: border-box;
		padding: 18px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: var(--surface);
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 12px;
		font-size: 12.5px;
		overflow: hidden;
	}
	.mini-in {
		height: 36px;
		display: flex;
		align-items: center;
		padding: 0 12px;
		border: 1px solid var(--line-strong);
		border-radius: 8px;
		background: var(--bg);
		overflow: hidden;
	}
	.ty2 {
		white-space: nowrap;
		overflow: hidden;
		border-right: 2px solid var(--accent-text);
	}
	.chips {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}
	.chips span {
		padding: 3px 9px;
		border-radius: 20px;
		border: 1px solid var(--line-strong);
		color: var(--muted);
	}
	.hours {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 8px;
		height: 100%;
	}
	.hours div {
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		align-items: center;
		gap: 6px;
		color: var(--faint);
	}
	.hours i {
		width: 100%;
		border-radius: 4px;
		background: var(--accent-fill);
		transform-origin: bottom;
	}
	.hours .off::before {
		content: '';
		flex: 1;
		width: 100%;
		border-radius: 4px;
		background: var(--hatch-faint);
		opacity: 0.6;
	}
	.today {
		display: flex;
		flex-direction: column;
	}
	.tr {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 7px 0;
		border-top: 1px solid var(--line);
	}
	.tr:first-child {
		border-top: 0;
	}
	.tr b {
		width: 16px;
		height: 16px;
		border-radius: 5px;
		border: 1.5px solid var(--line-strong);
		flex: none;
	}
	.tr em {
		margin-left: auto;
		font-style: normal;
		color: var(--faint);
	}
	.tr.done,
	.tr.tick {
		color: var(--faint);
		text-decoration: line-through;
	}
	.tr.done b,
	.tr.tick b {
		background: var(--accent);
		border-color: var(--accent);
	}

	/* ---- feature rows ---- */
	.feats {
		display: flex;
		flex-direction: column;
		gap: 120px;
	}
	.feat {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
		gap: 64px;
		align-items: center;
	}
	.feat.flip .txt {
		order: 2;
	}
	.txt p {
		margin-top: 18px;
		font-size: 17px;
		max-width: 46ch;
	}
	.panel {
		position: relative;
		border: 1px solid var(--line);
		border-radius: 14px;
		background: var(--surface);
		padding: 20px;
		font-size: 12.5px;
		min-height: 320px;
		box-sizing: border-box;
		overflow: hidden;
	}

	/* warned early */
	.alert {
		position: relative;
		height: 46px;
		margin-bottom: 16px;
	}
	.alert > div {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 14px;
		border-radius: 10px;
	}
	.bad {
		border: 1px solid color-mix(in srgb, var(--danger) 45%, transparent);
		color: var(--danger);
		background: var(--danger-wash);
		opacity: 0;
	}
	.good {
		border: 1px solid color-mix(in srgb, var(--accent-fill) 45%, transparent);
		color: var(--accent-text);
		background: var(--accent-wash);
	}
	.fix {
		margin-left: auto;
		padding: 5px 10px;
		border-radius: 7px;
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
		white-space: nowrap;
	}
	.wkb {
		position: relative;
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 10px;
		height: 220px;
		align-items: end;
	}
	.wcol {
		display: flex;
		flex-direction: column-reverse;
		gap: 3px;
		height: 100%;
	}
	.wcol i {
		display: block;
		border-radius: 4px;
		transform-origin: bottom;
	}
	.over {
		height: 16%;
		background: var(--hatch-danger);
		border: 1px solid var(--danger);
		box-sizing: border-box;
		opacity: 0;
	}
	.offday {
		background: var(--hatch-faint);
		border-radius: 4px;
		opacity: 0.45;
	}
	.limit {
		position: absolute;
		left: 0;
		right: 0;
		top: 14%;
		border-top: 1px dashed var(--faint);
		text-align: right;
		color: var(--faint);
		font-size: 11.5px;
		padding-top: 4px;
	}

	/* move anything */
	.days {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.day {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 40px;
		box-sizing: border-box;
		padding: 0 8px;
		border: 1px solid var(--line);
		border-radius: 9px;
		background: var(--bg);
	}
	.dn {
		width: 34px;
		flex: none;
		color: var(--faint);
		font-size: 11.5px;
	}
	.s {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 28px;
		padding: 0 9px;
		border-radius: 7px;
		border: 1px solid var(--line);
		background: var(--raised);
		font-size: 11.5px;
		white-space: nowrap;
	}
	.s::before {
		content: '';
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--c);
		flex: none;
	}
	.leave {
		opacity: 0;
	}
	.land {
		border-color: color-mix(in srgb, var(--accent-fill) 50%, transparent);
	}
	/* the dragged copy travels from the Thu row (index 3) to Sat (index 5): rows are 46px apart */
	.ghost {
		position: absolute;
		left: 51px;
		top: 144px;
		opacity: 0;
		pointer-events: none;
		box-shadow: var(--shadow-pop);
	}
	.cursor {
		position: absolute;
		width: 20px;
		left: 110px;
		top: 156px;
		opacity: 0;
	}
	.cursor path {
		fill: var(--text);
		stroke: var(--bg);
		stroke-width: 1.5;
		stroke-linejoin: round;
	}
	.toast {
		margin-top: 16px;
		display: inline-block;
		padding: 9px 14px;
		border-radius: 10px;
		border: 1px solid var(--line-strong);
		background: var(--raised);
	}
	.toast b {
		color: var(--accent-text);
		font-weight: 500;
	}

	/* timer */
	.timer {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 28px;
		align-items: center;
	}
	.tring {
		position: relative;
		width: 220px;
		height: 220px;
	}
	.tring svg {
		position: absolute;
		inset: 0;
		transform: rotate(-90deg);
	}
	.trk,
	.arc {
		fill: none;
		stroke-width: 10;
	}
	.trk {
		stroke: var(--raised);
	}
	.arc {
		stroke: var(--accent-fill);
		stroke-linecap: round;
		stroke-dasharray: 553;
		stroke-dashoffset: 180;
	}
	.mid {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
	}
	.mid span {
		color: var(--accent-text);
		font-size: 10.5px;
		font-weight: 600;
		letter-spacing: 0.04em;
	}
	.mid b {
		font-size: 44px;
		font-weight: 600;
		letter-spacing: -0.03em;
		line-height: 1.1;
	}
	.mid small {
		color: var(--muted);
	}
	.tlog {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.lrow {
		display: flex;
		gap: 10px;
		padding: 9px 0;
		border-bottom: 1px solid var(--line);
		white-space: nowrap;
	}
	.sha,
	.dd {
		color: var(--accent-text);
	}
	.dd {
		margin-left: auto;
	}
	.meter {
		margin-top: 12px;
		height: 8px;
		border-radius: 4px;
		background: var(--raised);
		overflow: hidden;
	}
	.meter i {
		display: block;
		height: 100%;
		width: 62%;
		background: var(--accent-fill);
	}

	/* import */
	.import {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 20px;
		align-items: center;
	}
	.doc {
		padding: 18px;
		border-radius: 8px;
		background: #f6f7f9;
		color: #0f1114;
		transform: rotate(-2deg);
		box-shadow: var(--shadow-pop);
	}
	.doc b {
		display: block;
		margin-bottom: 8px;
		font-size: 12.5px;
	}
	.dr {
		display: flex;
		justify-content: space-between;
		padding: 6px 0;
		border-top: 1px solid #e3e6eb;
		gap: 8px;
	}
	.dr span {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	mark {
		background: #c8f65d;
		color: #0f1114;
		border-radius: 4px;
		padding: 0 4px;
		white-space: nowrap;
	}
	.got {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.gl {
		color: var(--faint);
	}
	.gi {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 9px 10px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--raised);
	}
	.gi i {
		width: 8px;
		height: 8px;
		border-radius: 50%;
	}
	.busy {
		margin-top: 4px;
		color: var(--muted);
		font-size: 11.5px;
	}

	/* ---- everything else ---- */
	.more {
		list-style: none;
		margin: 44px 0 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		border-top: 1px solid var(--line);
	}
	.more li {
		display: flex;
		gap: 14px;
		padding: 26px 24px 26px 0;
		border-bottom: 1px solid var(--line);
	}
	.more b {
		display: block;
		font-weight: 600;
		margin-bottom: 4px;
	}
	.more p {
		font-size: 14px;
	}
	.ic {
		flex: none;
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border-radius: 9px;
		background: var(--raised);
		color: var(--text);
	}

	/* ---- privacy ---- */
	.privacy {
		margin-top: 120px;
		padding: 100px 0;
		background: var(--surface);
		border-block: 1px solid var(--line);
	}
	.pgrid {
		display: grid;
		grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
		gap: 64px;
		align-items: center;
	}
	.plede {
		margin-top: 14px;
		font-size: 17px;
	}
	.pl {
		list-style: none;
		margin: 32px 0 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 22px 28px;
	}
	.pl li {
		display: flex;
		gap: 12px;
		color: var(--muted);
		font-size: 14px;
		line-height: 1.5;
	}
	.pl b {
		display: block;
		color: var(--text);
		font-weight: 600;
		margin-bottom: 2px;
	}
	.pl svg {
		flex: none;
		width: 22px;
		height: 22px;
		fill: none;
		stroke: var(--accent-text);
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.plink {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		margin-top: 28px;
		color: var(--text);
		font-weight: 500;
	}
	.vault {
		border: 1px solid var(--line-strong);
		border-radius: 14px;
		background: var(--bg);
		padding: 8px 18px 14px;
		font-size: 13px;
	}
	.vh {
		padding: 14px 0 8px;
		color: var(--faint);
		font-size: 11.5px;
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}
	.vr {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 0;
		border-top: 1px solid var(--line);
	}
	.vr span:first-child {
		color: var(--muted);
	}
	.sealed {
		color: var(--accent-text);
	}
	.vr.no span:last-child {
		color: var(--faint);
	}

	/* ---- faq ---- */
	.faq {
		margin-top: 40px;
		border-top: 1px solid var(--line);
	}
	details {
		border-bottom: 1px solid var(--line);
	}
	summary {
		list-style: none;
		cursor: pointer;
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 16px;
		padding: 20px 0;
		font-size: 17px;
		font-weight: 500;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary :global(svg) {
		flex: none;
		color: var(--faint);
		transition: transform 0.2s var(--ease-out-expo);
	}
	details[open] summary :global(svg) {
		transform: rotate(45deg);
	}
	summary:focus-visible {
		outline: 2px solid var(--accent-text);
		outline-offset: 4px;
		border-radius: 4px;
	}
	details p {
		padding: 0 40px 22px 0;
		font-size: 15px;
	}

	/* ---- close ---- */
	.close {
		padding-top: 140px;
		padding-bottom: 120px;
		text-align: center;
		display: flex;
		flex-direction: column;
		align-items: center;
	}
	.close h2 {
		font-size: clamp(40px, 6vw, 72px);
	}
	.close p {
		margin: 16px 0 28px;
		font-size: 17px;
	}
	.go {
		height: 46px;
		padding: 0 22px;
		font-size: 15px;
	}

	/* ---- motion: each visual loops its own moment; without motion they show the end state ---- */
	@media (prefers-reduced-motion: no-preference) {
		.ty2 {
			animation: type2 7s steps(23) infinite;
		}
		.hours i {
			animation: rise 7s var(--ease-out-expo) infinite;
		}
		.tr.tick {
			animation: tickrow 7s infinite;
		}
		.tr.tick b {
			animation: tickbox 7s infinite;
		}
		.bad {
			animation: badA 9s infinite;
		}
		.good {
			animation: goodA 9s infinite;
		}
		.fix {
			animation: press 9s infinite;
		}
		.over {
			animation: overA 9s var(--ease-out-expo) infinite;
		}
		.grow {
			animation: growA 9s var(--ease-out-expo) infinite;
		}
		.leave {
			animation: leaveA 9s infinite;
		}
		.land {
			animation: landA 9s infinite;
		}
		.ghost {
			animation: ghostA 9s cubic-bezier(0.65, 0, 0.35, 1) infinite;
		}
		.cursor {
			animation: curA 9s cubic-bezier(0.65, 0, 0.35, 1) infinite;
		}
		.grow2 {
			animation: grow2A 9s var(--ease-out-expo) infinite;
		}
		.toast {
			animation: toastA 9s infinite;
		}
		.arc {
			animation: sweep 12s linear infinite;
		}
		.lrow.new {
			animation: rowA 12s var(--ease-out-expo) infinite;
		}
		mark {
			animation: markA 8s infinite;
		}
		.gi {
			animation: giA 8s var(--ease-out-expo) infinite;
		}
	}
	@keyframes type2 {
		0% {
			max-width: 0;
		}
		30%,
		100% {
			max-width: 23ch;
		}
	}
	@keyframes rise {
		0%,
		10% {
			transform: scaleY(0);
		}
		35%,
		100% {
			transform: none;
		}
	}
	@keyframes tickrow {
		0%,
		40% {
			color: var(--text);
			text-decoration: none;
		}
		45%,
		100% {
			color: var(--faint);
			text-decoration: line-through;
		}
	}
	@keyframes tickbox {
		0%,
		40% {
			background: transparent;
			border-color: var(--line-strong);
		}
		45%,
		100% {
			background: var(--accent);
			border-color: var(--accent);
		}
	}
	@keyframes badA {
		0%,
		48% {
			opacity: 1;
		}
		54%,
		94% {
			opacity: 0;
		}
		100% {
			opacity: 1;
		}
	}
	@keyframes goodA {
		0%,
		48% {
			opacity: 0;
		}
		54%,
		94% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes press {
		0%,
		40%,
		48%,
		100% {
			transform: none;
		}
		44% {
			transform: scale(0.92);
		}
	}
	@keyframes overA {
		0%,
		46% {
			opacity: 1;
		}
		56%,
		94% {
			opacity: 0;
		}
		100% {
			opacity: 1;
		}
	}
	@keyframes growA {
		0%,
		46% {
			transform: scaleY(0.55);
		}
		58%,
		94% {
			transform: none;
		}
		100% {
			transform: scaleY(0.55);
		}
	}
	@keyframes leaveA {
		0%,
		22% {
			opacity: 1;
		}
		24%,
		94% {
			opacity: 0;
		}
		100% {
			opacity: 1;
		}
	}
	@keyframes landA {
		0%,
		46% {
			opacity: 0;
		}
		50%,
		94% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes ghostA {
		0%,
		22% {
			opacity: 0;
			transform: none;
		}
		24% {
			opacity: 1;
			transform: rotate(-2deg);
		}
		46% {
			opacity: 1;
			transform: translateY(92px) rotate(-2deg);
		}
		48%,
		100% {
			opacity: 0;
			transform: translateY(92px);
		}
	}
	@keyframes curA {
		0%,
		10% {
			opacity: 0;
			transform: translate(160px, 40px);
		}
		18%,
		24% {
			opacity: 1;
			transform: none;
		}
		46%,
		52% {
			opacity: 1;
			transform: translateY(92px);
		}
		70%,
		100% {
			opacity: 0;
			transform: translate(160px, 130px);
		}
	}
	@keyframes grow2A {
		0%,
		50% {
			opacity: 0;
		}
		58%,
		94% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes toastA {
		0%,
		52% {
			opacity: 0;
			transform: translateY(6px);
		}
		58%,
		94% {
			opacity: 1;
			transform: none;
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes sweep {
		0% {
			stroke-dashoffset: 60;
		}
		60% {
			stroke-dashoffset: 550;
		}
		61%,
		100% {
			stroke-dashoffset: 553;
		}
	}
	@keyframes rowA {
		0%,
		60% {
			opacity: 0;
			transform: translateY(-6px);
		}
		66%,
		96% {
			opacity: 1;
			transform: none;
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes markA {
		0%,
		5% {
			background: transparent;
		}
		12%,
		94% {
			background: #c8f65d;
		}
		100% {
			background: transparent;
		}
	}
	@keyframes giA {
		0%,
		8% {
			opacity: 0;
			transform: translateX(-10px);
		}
		16%,
		94% {
			opacity: 1;
			transform: none;
		}
		100% {
			opacity: 0;
		}
	}

	/* ---- tablet & phone ---- */
	@media (max-width: 980px) {
		.feat,
		.pgrid {
			grid-template-columns: minmax(0, 1fr);
			gap: 32px;
		}
		.feat.flip .txt {
			order: 0;
		}
		.more {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	@media (max-width: 720px) {
		.wrap {
			padding: 0 16px;
		}
		.block {
			padding-top: 80px;
		}
		.feats {
			gap: 80px;
		}
		.steps {
			grid-template-columns: minmax(0, 1fr);
			gap: 36px;
		}
		.more,
		.pl {
			grid-template-columns: minmax(0, 1fr);
		}
		.more li {
			padding-right: 0;
		}
		.panel {
			padding: 14px;
			min-height: 0;
		}
		.timer {
			grid-template-columns: minmax(0, 1fr);
			justify-items: center;
		}
		.tlog {
			width: 100%;
		}
		.import {
			grid-template-columns: minmax(0, 1fr);
		}
		.privacy {
			margin-top: 80px;
			padding: 72px 0;
		}
		.close {
			padding-top: 96px;
			padding-bottom: 88px;
		}
		details p {
			padding-right: 0;
		}
	}
</style>
