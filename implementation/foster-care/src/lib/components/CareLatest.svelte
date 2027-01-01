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
	const weight = $derived(care.latest.find((item) => item.id === 'weight'));
	const first = $derived(care.latest.filter((item) => item.first && item.id !== 'weight'));
	const others = $derived(care.latest.filter((item) => !item.first && item.id !== 'weight'));
	const link = (item: { id: string }) => `${base}/updates/add?metric=${item.id}#${item.id}`;
</script>

{#snippet latest(item: CareRecord['latest'][number])}
	<span class="metric-name">{item.label}</span>
	<span class="metric-value">
		{#if item.text}
			<strong>{item.text}</strong>
			{#if item.urgent}<span class="urgent-mark"><Icon name="alert" />Marked urgent</span>{/if}
			<span class="soft">{item.when}</span>
		{:else}
			<span class="soft">Not recorded</span>
		{/if}
	</span>
{/snippet}

{#snippet metrics(items: CareRecord['latest'])}
	<ul class="metrics">
		{#each items as item (item.id)}
			<li>
				{#if care.canChange}<a class="metric" href={link(item)}>{@render latest(item)}<Icon name="next" /></a>
				{:else}<span class="metric">{@render latest(item)}</span>{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<section class="health" aria-labelledby="health">
	<h2 id="health" class="health-title">Health</h2>
	{#if weight}
		<div class="weight-area">
			<div class="latest-weight">
				<div>
					<span class="soft">{weight.label}</span>
					{#if weight.text}<strong>{weight.text}</strong><span class="soft">{weight.when}</span>{:else}<span>Not recorded</span>{/if}
					{#if weights.change}<span class="change">{weights.change}</span>{/if}
				</div>
				{#if care.canChange}<a class="button" href={link(weight)}><Icon name="plus" />Log</a>{/if}
			</div>
			<WeightChart history={weights} {base} />
		</div>
	{/if}
	{@render metrics(first)}
	{#if others.length}
		<details class="more">
			<summary>More</summary>
			{@render metrics(others)}
		</details>
		<!-- A tall screen has room for all of them. Styles show one or the other. -->
		<div class="tall-only">{@render metrics(others)}</div>
	{/if}
</section>
