<script lang="ts">
	import type { IssueList } from '#lib/server/foster-care/issues.ts';
	import Icon from './Icon.svelte';
	import IssueCards from './IssueCards.svelte';

	let { issues }: { issues: IssueList } = $props();
	const base = $derived(`/animals/${issues.animal.id}/issues`);
</script>

{#if issues.canChange || issues.open.length || issues.past.length}
	<section class="health-issues" aria-labelledby="issues">
		<div class="title-row">
			<h2 id="issues">Health issues</h2>
			{#if issues.canChange}<a class="button quiet compact" href="{base}/add"><Icon name="plus" />Add issue</a>{/if}
		</div>
		{#if issues.open.length}<IssueCards animalId={issues.animal.id} issues={issues.open} />{/if}
		{#if issues.past.length || issues.removed.length}
			<p class="past-issues"><a href={base}>{issues.past.length ? `Past issues (${issues.past.length})` : `Removed issues (${issues.removed.length})`}</a></p>
		{/if}
	</section>
{/if}
