<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { projectColor } from '#lib/color.js';
	import type { BoardTicket } from '#lib/board.js';
	import { dayMonth, fmtMinutes, localDate } from '#lib/date.js';
	import ProjectTag from './ProjectTag.svelte';
	import Icon from './Icon.svelte';
	import LabelChip from './LabelChip.svelte';
	import Tooltip from './Tooltip.svelte';
	import { labelName } from '#lib/labels.js';

	/**
	 * One ticket on the board. Simple: project, title, due date and priority. Detailed: the notes, labels,
	 * time logged against the estimate, subtasks, difficulty and what it waits on. The project colour runs
	 * down the left edge; a ticket that will not fit carries the red hatch.
	 */
	let {
		t,
		detailed = false,
		sel = false,
		dim = false,
		ring = false,
		pickup = false,
		bare = false,
		onopen,
		ondragstart,
		ondragend,
		onpickup,
		onhover
	}: {
		t: BoardTicket;
		detailed?: boolean;
		sel?: boolean;
		/** Not a choice while picking tickets for After. */
		dim?: boolean;
		/** Something the hovered ticket waits on. */
		ring?: boolean;
		/** A backlog card: offers "Pick up" in place of a due date. */
		pickup?: boolean;
		/** Inside its project's card, which already names the project. */
		bare?: boolean;
		onopen: () => void;
		ondragstart: (e: DragEvent) => void;
		ondragend: () => void;
		onpickup?: () => void;
		onhover?: (on: boolean) => void;
	} = $props();

	const LEVELS = [m.item_level_light, m.item_level_easy, m.item_level_medium, m.item_level_hard, m.item_level_hardest];
	const project = $derived(data.projectById.get(t.project_id));
	const today = $derived(localDate());
	const late = $derived(t.status !== 'done' && !!t.due_at && localDate(t.due_at) < today);
	const short = $derived(data.overloadedById.get(t.id));
	// what holds it back: its own waits and those of what it sits in (its parent, its project)
	const waiting = $derived(data.ws.blockers(t.id));
	const waitTitles = $derived(waiting.map((id) => data.nameOf(id)).join(', '));
	const kids = $derived(data.kidsByParent.get(t.id) ?? []);
	const kidsDone = $derived(kids.filter((k) => k.status === 'done' || k.done_at).length);
	const labels = $derived(data.labelsOf(t.id));
	/** One row of tags: the first few, then +N (never past +9) with every name in its tooltip. */
	const TAGS = 2;
	const extra = $derived(labels.slice(TAGS));
	const extraNames = $derived(extra.map((l) => labelName(l)).join(', '));
	const logged = $derived(data.loggedByItem.get(t.id) ?? 0);
	const pct = $derived(Math.min(100, Math.round((logged / Math.max(1, t.est_minutes)) * 100)));
	const timeText = $derived(m.card_logged({ done: fmtMinutes(logged), est: fmtMinutes(t.est_minutes) }));
</script>

{#snippet waitsTip()}
	<div class="h"><Icon name="lock" size={12} />{m.tip_waits_heading()}</div>
	<ul>{#each waiting as w (w)}<li>{data.nameOf(w)}</li>{/each}</ul>
{/snippet}

<div
	class="tk"
	class:sel
	class:dim
	class:ring
	class:done={t.status === 'done'}
	class:wf={!!short}
	class:detailed
	class:bare
	style="--c: {project ? projectColor(project.color) : 'var(--line-strong)'}"
	role="button"
	tabindex="0"
	draggable="true"
	aria-pressed={sel}
	{ondragstart}
	{ondragend}
	onclick={onopen}
	onmouseenter={() => onhover?.(true)}
	onmouseleave={() => onhover?.(false)}
	onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), onopen())}
>
	<div class="head">
		{#if !bare}<span class="who"><ProjectTag {project} /></span>{/if}
		<span class="when">
			<!-- detailed, a wait is the red lock up here (with how many), and the tooltip names them -->
			{#if waiting.length && detailed}<Tooltip tip={waitsTip}><span class="lock" role="img" aria-label={m.card_blocked({ titles: waitTitles })}><Icon name="lock" size={12} />{#if waiting.length > 1}<span class="num">{waiting.length}</span>{/if}</span></Tooltip>{/if}
			{#if t.due_at}<span class="due num" class:late>{dayMonth(localDate(t.due_at))}</span>{/if}
			<span class="p p{t.priority}">P{t.priority}</span>
		</span>
	</div>

	<span class="t">{t.title}</span>

	{#if waiting.length && !detailed}
		<Tooltip tip={waitsTip}>
			<span class="wait" role="img" aria-label={m.card_blocked({ titles: waitTitles })}><Icon name="lock" size={12} />{m.card_after_short({ title: data.nameOf(waiting[0]) })}{#if waiting.length > 1}<span class="num">+{waiting.length - 1}</span>{/if}</span>
		</Tooltip>
	{/if}

	{#if detailed}
		<div class="desc">
			<span class="dl">{m.card_description()}</span>
			{#if t.notes}<p class="notes">{t.notes}</p>{:else}<p class="notes none">{m.card_no_description()}</p>{/if}
		</div>
		{#if labels.length}
			<span class="tags">
				{#each labels.slice(0, TAGS) as l (l.id)}<LabelChip label={l} />{/each}
				{#if extra.length}<Tooltip text={extraNames}><span class="more num">+{Math.min(9, extra.length)}</span></Tooltip>{/if}
			</span>
		{/if}
		{#if short}<span class="short" role="status">{m.card_short({ time: fmtMinutes(short.minutes), date: t.due_at ? dayMonth(localDate(t.due_at)) : '' })}</span>{/if}
		<div class="foot">
			<Tooltip text={timeText}><span class="bar" role="img" aria-label={timeText}><b style="width: {pct}%"></b></span></Tooltip>
			<span class="nums">
				<span class="num">{fmtMinutes(logged)} / {fmtMinutes(t.est_minutes)}</span>
				<Tooltip>
					{#snippet tip()}
						<div class="h"><span class="big">{#each [1, 2, 3, 4, 5] as i (i)}<i class:on={i <= t.difficulty}></i>{/each}</span>{LEVELS[t.difficulty - 1]?.() ?? t.difficulty}</div>
						<div class="sub">{m.tip_difficulty_of({ n: t.difficulty })} · {timeText}</div>
					{/snippet}
					<span class="dots" role="img" aria-label={m.item_difficulty({ level: LEVELS[t.difficulty - 1]?.() ?? t.difficulty })}>
						{#each [1, 2, 3, 4, 5] as i (i)}<i class:on={i <= t.difficulty}></i>{/each}
					</span>
				</Tooltip>
				<span class="sp"></span>
				{#if kids.length}<Tooltip text={m.card_subtasks({ done: kidsDone, total: kids.length })}><span class="num">{kidsDone}/{kids.length}</span></Tooltip>{/if}
			</span>
		</div>
	{/if}

	{#if pickup}
		<Tooltip text={m.board_pickup_tip()}><button class="pick" onclick={(e) => (e.stopPropagation(), onpickup?.())}>{m.board_pickup()}</button></Tooltip>
	{/if}
</div>

<style>
	.tk {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 7px;
		padding: 10px 11px 10px 12px;
		border: 1px solid var(--line);
		border-left: 3px solid var(--c);
		border-radius: 10px;
		background: var(--raised);
		cursor: pointer;
		transition:
			background-color 0.15s ease-out,
			opacity 0.15s ease-out;
		/* off screen, a card is not laid out: the board can ease its width beside the panel at full frame rate
		   (the clip margin keeps the hatch, which sits on the left border) */
		content-visibility: auto;
		contain-intrinsic-size: auto 72px;
		overflow-clip-margin: 4px;
	}
	.tk:hover {
		background: var(--hover);
	}
	.tk.sel {
		outline: 2px solid var(--accent-text);
		outline-offset: 1px;
	}
	.tk.ring {
		outline: 1.5px dashed var(--warn);
		outline-offset: 1px;
	}
	.tk.dim {
		opacity: 0.55;
	}
	.tk.done .t {
		color: var(--faint);
		text-decoration: line-through;
	}
	.tk.wf::before {
		content: '';
		position: absolute;
		left: -3px;
		top: 8px;
		bottom: 8px;
		width: 4px;
		border-radius: 2px;
		background: var(--hatch-danger);
	}
	/* simple: project and title on the left; the date with the priority under it on the right */
	.tk:not(.detailed) {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		grid-template-areas:
			'who when'
			't when'
			'wait wait'
			'pick pick';
		gap: 6px 10px;
	}
	.tk:not(.detailed) .head {
		display: contents;
	}
	.tk:not(.detailed) .who {
		grid-area: who;
	}
	.tk:not(.detailed) .t {
		grid-area: t;
	}
	.tk:not(.detailed) .when {
		grid-area: when;
		flex-direction: column;
		align-items: flex-end;
		gap: 5px;
	}
	.tk:not(.detailed) .pick {
		grid-area: pick;
	}
	.tk:not(.detailed) .wait {
		grid-area: wait;
	}
	/* inside its project's card, which already carries the project colour */
	.tk.bare {
		border-left: 1px solid var(--line);
	}
	.tk.bare:not(.detailed) {
		grid-template-areas:
			't when'
			'wait wait'
			'pick pick';
	}
	.head {
		display: flex;
		align-items: flex-start;
		gap: 8px;
	}
	.who {
		flex: 1;
		min-width: 0;
	}
	.when {
		display: flex;
		align-items: center;
		gap: 6px;
		flex: none;
	}
	.t {
		font-weight: 500;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}
	.due {
		color: var(--text);
		font-size: 12px;
	}
	.due.late {
		color: var(--danger);
	}
	/* waiting: a red lock and what it is waiting for. Red is the lock's alone: the hatch marks won't-fit. */
	.wait {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		align-self: flex-start;
		max-width: 100%;
		padding: 0 7px;
		border: 1px solid color-mix(in srgb, var(--danger) 40%, transparent);
		border-radius: 6px;
		background: var(--danger-wash);
		color: var(--danger);
		font-size: 11.5px;
		line-height: 18px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.p {
		padding: 0 5px;
		border: 1px solid var(--control-line);
		border-radius: 4px;
		font-size: 11px;
		font-weight: 600;
		line-height: 16px;
		color: var(--muted);
	}
	.p1 {
		color: var(--danger);
		border-color: color-mix(in srgb, var(--danger) 50%, transparent);
		background: var(--danger-wash);
	}
	.p2 {
		color: var(--warn);
		border-color: color-mix(in srgb, var(--warn) 45%, transparent);
	}
	.notes {
		margin: 0;
		color: var(--muted);
		font-size: 12.5px;
		line-height: 1.45;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	/* one row: the tags past the first two are the +N */
	.tags {
		display: flex;
		flex-wrap: nowrap;
		align-items: center;
		gap: 5px;
		overflow: hidden;
	}
	.more {
		flex: none;
		color: var(--muted);
		font-size: 12px;
		cursor: default;
	}
	/* a wait: the red lock, with how many things it waits on */
	.lock {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		color: var(--danger);
		font-size: 12px;
	}
	/* the description: a quiet label, a rule under it, then the notes (or the note that there are none) */
	.desc {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}
	.dl {
		padding-bottom: 4px;
		border-bottom: 1px solid var(--line);
		color: var(--faint);
		font-size: 11.5px;
	}
	.none {
		font-style: italic;
		color: var(--faint);
	}
	.short {
		padding: 4px 8px 4px 10px;
		border: 1px solid color-mix(in srgb, var(--danger) 40%, transparent);
		border-radius: 7px;
		background: var(--danger-wash);
		color: var(--danger);
		font-size: 12px;
	}
	.foot {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-top: 2px;
		padding-top: 8px;
		border-top: 1px solid var(--line);
	}
	/* 3px of bar in a 12px band the pointer counts as being on (the transparent border is hit-tested, not painted;
	   the negative margin keeps the layout where it was) */
	.bar {
		box-sizing: content-box;
		height: 3px;
		border: 4.5px solid transparent;
		margin: -4.5px 0;
		border-radius: 6px;
		background: var(--line) padding-box;
		overflow: hidden;
	}
	.bar b {
		display: block;
		height: 100%;
		background: var(--accent-fill);
		transition: width 0.4s var(--ease-out-expo);
	}
	/* on a narrow column the pieces wrap whole, never mid-piece */
	.nums {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 10px;
		white-space: nowrap;
		color: var(--muted);
		font-size: 12px;
	}
	.sp {
		flex: 1;
	}
	/* the dots are small: the tooltip (the difficulty, written out) answers anywhere around them */
	.dots {
		display: inline-flex;
		gap: 3px;
		padding: 6px 4px;
		margin: -6px -4px;
		cursor: default;
	}
	.dots i {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--line-strong);
	}
	.dots i.on {
		background: var(--muted);
	}
	.pick {
		/* the whole bottom of the card, and a good target to hit */
		align-self: stretch;
		justify-self: stretch;
		height: 36px;
		padding: 0 10px;
		border: 1px solid var(--control-line);
		border-radius: 7px;
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: 12.5px;
		font-weight: 500;
	}
	.pick:hover {
		background: var(--hover);
	}
</style>
