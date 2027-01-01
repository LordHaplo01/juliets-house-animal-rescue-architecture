<script lang="ts">
	import type { IssueCard } from '#lib/server/foster-care/issues.ts';

	let { animalId, issues }: { animalId: string; issues: IssueCard[] } = $props();
</script>

<ul class="issues">
	{#each issues as issue (issue.id)}
		<li>
			<a class="issue" href="/animals/{animalId}/issues/{issue.id}">
				<strong>{issue.title}</strong>
				<span class="soft">{issue.statusLabel} · {issue.checked}{issue.contagious ? ' · Contagious' : ''}</span>
			</a>
		</li>
	{/each}
</ul>
