<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { filters, scopePlan } from '#lib/state/filters.svelte.js';
	import { fmtMinutes } from '#lib/date.js';
	import Icon from '../Icon.svelte';

	const courseOf = (id: string) => data.itemById.get(id)?.course_id;
	const short = $derived(scopePlan(data.plan, courseOf).overloaded);
	const first = $derived(short[0] && data.itemById.get(short[0].item_id));
</script>

{#if first}
	<div class="alert" role="status">
		<span class="icon"><Icon name="alert" size={16} /></span>
		<p>
			{m.alert_lead({ count: short.length })}
			<b>{data.courseById.get(first.course_id)?.code} {first.title}</b>
			<span class="num">{m.alert_short_by({ time: fmtMinutes(short[0].minutes) })}</span>
		</p>
		<a class="btn" href="/settings">{m.alert_add_time()}<Icon name="arrow" size={14} /></a>
	</div>
{/if}

<style>
	.alert {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 10px 10px 14px;
		border: 1px solid color-mix(in srgb, var(--danger) 45%, transparent);
		border-radius: 10px;
		background: var(--danger-wash);
		animation: in 0.5s var(--ease-out-expo) both;
	}
	@keyframes in {
		from {
			opacity: 0;
			transform: translateY(-4px);
		}
	}
	.icon {
		color: var(--danger);
		display: grid;
	}
	p {
		margin: 0;
		flex: 1 1 220px;
		font-size: 13.5px;
	}
	b {
		font-weight: 600;
	}
	.btn {
		height: 30px;
		font-size: 12.5px;
	}
	@media (max-width: 560px) {
		.alert {
			flex-wrap: wrap;
		}
		.btn {
			margin-left: 28px;
		}
	}
</style>
