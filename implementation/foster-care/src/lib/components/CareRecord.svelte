<script lang="ts">
	import type { CareRecord, HistoryFilter } from '#lib/server/foster-care/updates.ts';
	import Icon from './Icon.svelte';
	import Lines from './Lines.svelte';

	interface Props {
		animal: { id: string; name: string };
		care: CareRecord;
		filters: [HistoryFilter, string][];
	}
	let { animal, care, filters }: Props = $props();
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
	<h2 id="health">Health</h2>
	{#if weight}
		<div class="latest-weight">
			<div>
				<span class="soft">{weight.label}</span>
				{#if weight.text}<strong>{weight.text}</strong><span class="soft">{weight.when}</span>{:else}<span>Not recorded</span>{/if}
			</div>
			{#if care.canChange}<a class="button" href={link(weight)}><Icon name="plus" />Log</a>{/if}
		</div>
	{/if}
	{@render metrics(first)}
	{#if others.length}
		<details class="more">
			<summary>More</summary>
			{@render metrics(others)}
		</details>
	{/if}
</section>

{#if care.any}
	<section class="history" id="history" aria-labelledby="history-title">
		<h2 id="history-title">History</h2>
		<nav class="filters" aria-label="Show in history">
			{#each filters as [filter, label] (filter)}
				<a href="{base}{filter === 'all' ? '' : `?show=${filter}`}#history" aria-current={care.filter === filter ? 'true' : undefined} data-sveltekit-noscroll>{label}</a>
			{/each}
		</nav>
		{#each care.days as day (day.label)}
			<h3>{day.label}</h3>
			<ul class="entries">
				{#each day.items as item (item.id)}
					<li>
						{#if item.movedTo}
							<p class="entry moved">
								<span class="soft">{item.time}</span>
								<span>Moved to <a href="/animals/{item.movedTo.id}">{item.movedTo.name}</a> <span class="soft">{item.movedTo.when}, by {item.movedTo.by}</span></span>
							</p>
						{:else}
							<!-- One tap opens it for editing. -->
							<a class="entry" href="{base}/updates/{item.id}{care.canChange ? '/edit' : ''}">
								<span class="soft">{item.time}</span>
								<Lines lines={item.lines} note={item.note} />
							</a>
							{#if item.edited || item.movedFrom}
								<p class="entry-notes">
									{#if item.edited}<a href="{base}/updates/{item.id}#earlier">Edited</a>{/if}
									{#if item.movedFrom}<span class="soft">Moved from <a href="/animals/{item.movedFrom.id}">{item.movedFrom.name}</a></span>{/if}
								</p>
							{/if}
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="soft">Nothing of this kind is recorded.</p>
		{/each}
		{#if care.more}
			<p class="removed-link"><a href="{base}?show={care.filter}&whole#history" data-sveltekit-noscroll>Show the whole history</a></p>
		{/if}
	</section>
{/if}
{#if care.removed}
	<p class="removed-link"><a href="{base}/updates/removed">Removed updates ({care.removed})</a></p>
{/if}
