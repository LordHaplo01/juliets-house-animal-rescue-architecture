<script lang="ts">
	import type { IssueList } from '#lib/server/foster-care/issues.ts';
	import IssueCards from './IssueCards.svelte';

	/** Open issues have their own panel, above everything else. Without any, a small panel goes last. */
	let { issues }: { issues: IssueList } = $props();
	const base = $derived(`/animals/${issues.animal.id}/issues`);
</script>

<section class="panel health-issues" aria-labelledby="issues">
	{#if issues.open.length}
		<h2 id="issues">Open health issues</h2>
		<IssueCards animalId={issues.animal.id} issues={issues.open} />
	{:else}
		<h2 id="issues">Health issues</h2>
		<p class="soft">None open.</p>
	{/if}
	{#if issues.past.length || issues.removed.length}
		<p class="past-issues"><a href={base}>{issues.past.length ? `Past issues (${issues.past.length})` : `Removed issues (${issues.removed.length})`}</a></p>
	{/if}
</section>
