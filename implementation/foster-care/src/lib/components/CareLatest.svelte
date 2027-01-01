<script lang="ts">
	import type { CareRecord } from '#lib/server/foster-care/updates.ts';
	import type { WeightHistory } from '#lib/server/foster-care/weights.ts';
	import Icon from './Icon.svelte';
	import WeightChart from './WeightChart.svelte';

	interface Props {
		animal: { id: string; name: string };
		care: CareRecord;
		weights: WeightHistory;
	}
	let { animal, care, weights }: Props = $props();
	const base = $derived(`/animals/${animal.id}`);
	// Weight has its own panel, with the chart.
	const weight = $derived(care.latest.find((item) => item.id === 'weight'));
	const today = $derived(care.latest.filter((item) => item.today && item.id !== 'weight'));
	const remaining = $derived(care.latest.filter((item) => !item.today && item.id !== 'weight'));
	const link = (item: { id: string }) => `${base}/updates/add?metric=${item.id}#${item.id}`;
</script>

{#snippet urgent()}<span class="urgent-mark"><Icon name="alert" />Marked urgent</span>{/snippet}

{#snippet last(item: CareRecord['latest'][number])}
	<!-- The last known value is never hidden. -->
	<span>{item.label}{#if item.text}: {item.text}, {item.when}{:else if !care.canChange}: Not recorded{/if}</span>
	{#if item.urgent}{@render urgent()}{/if}
{/snippet}

<section class="panel today" aria-labelledby="today">
	<div class="title-row">
		<h2 id="today">Today</h2>
		<span class="soft">{care.todayAt ?? 'Nothing here yet'}</span>
	</div>
	{#if today.length}
		<ul class="results">
			{#each today as item (item.id)}
				<!-- Green only repeats what the words say. -->
				<li class={['result', item.ordinary && 'ordinary']}>
					<span>{item.label}</span>
					<strong>{item.text}</strong>
					{#if item.urgent}{@render urgent()}{/if}
				</li>
			{/each}
		</ul>
	{/if}
	{#if remaining.length}
		<h3>Not logged yet</h3>
		<ul class="remaining">
			{#each remaining as item (item.id)}
				<li>
					{#if care.canChange}<a href={link(item)}>{@render last(item)}</a>
					{:else}<span class="plain-result">{@render last(item)}</span>{/if}
				</li>
			{/each}
		</ul>
	{/if}
</section>

{#if weight}
	<section class="panel weight-area" aria-labelledby="weight">
		<div class="latest-weight">
			<div>
				<h2 id="weight">{weight.label}</h2>
				{#if weight.text}
					<p class="weight-now"><strong>{weight.text}</strong> <span class="soft">{weight.when}</span></p>
					{#if weights.change}<p>{weights.change}</p>{/if}
				{:else}
					<p class="soft">None yet. The chart starts with the third weight.</p>
				{/if}
			</div>
			{#if care.canChange}<a class="button quiet" href={link(weight)}>Log weight</a>{/if}
		</div>
		{#if weight.text}<WeightChart history={weights} {base} />{/if}
	</section>
{/if}
