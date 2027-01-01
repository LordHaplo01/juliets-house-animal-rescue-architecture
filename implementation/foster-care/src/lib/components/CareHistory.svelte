<script lang="ts">
	import { onMount } from 'svelte';
	import type { CareRecord, HistoryFilter } from '#lib/server/foster-care/updates.ts';
	import Lines from './Lines.svelte';

	interface Props {
		animal: { id: string; name: string; intake: { id: string; when: string } | null };
		care: CareRecord;
		filters: [HistoryFilter, string][];
	}
	let { animal, care, filters }: Props = $props();
	const base = $derived(`/animals/${animal.id}`);
	// Without scripts, a button sends the choice.
	let ready = $state(false);
	onMount(() => void (ready = true));
</script>

{#if care.any || animal.intake}
	<section class="history" id="history" aria-labelledby="history-title">
		<div class="title-row">
			<h2 id="history-title">History</h2>
			<form class="filter" action="{base}#history" data-sveltekit-noscroll data-sveltekit-keepfocus>
				<select name="show" aria-label="Show in history" value={care.filter} onchange={(event) => event.currentTarget.form?.requestSubmit()}>
					{#each filters as [filter, label] (filter)}<option value={filter}>{label}</option>{/each}
				</select>
				{#if !ready}<button class="quiet">Show</button>{/if}
			</form>
		</div>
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
								<Lines lines={item.lines.filter((line) => line.urgent)} note={item.note} />
								{#if item.summary}<span class={['line', item.note && 'soft']}>{item.summary}</span>{/if}
							</a>
							{#if item.edited || item.movedFrom || item.issues.length}
								<p class="entry-notes">
									{#if item.edited}<a href="{base}/updates/{item.id}#earlier">Edited</a>{/if}
									{#each item.issues as issue (issue.id)}<a href="{base}/issues/{issue.id}">{issue.title}</a>{/each}
									{#if item.movedFrom}<span class="soft">Moved from <a href="/animals/{item.movedFrom.id}">{item.movedFrom.name}</a></span>{/if}
								</p>
							{/if}
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			{#if care.any}<p class="soft">Nothing of this kind is recorded.</p>{/if}
		{/each}
		{#if care.more}
			<p class="removed-link"><a href="{base}?show={care.filter}&whole#history" data-sveltekit-noscroll>Show the whole history</a></p>
		{/if}
		{#if animal.intake}
			<!-- Where the history starts -->
			<p class="from-intake"><a href="/intake/{animal.intake.id}">Intake report, {animal.intake.when}</a></p>
		{/if}
	</section>
{/if}
{#if care.removed}
	<p class="removed-link"><a href="{base}/updates/removed">Removed updates ({care.removed})</a></p>
{/if}
