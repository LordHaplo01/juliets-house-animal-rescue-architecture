<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import IssueCards from '#lib/components/IssueCards.svelte';

	let { data } = $props();
	const issues = $derived(data.issues);
	const lists = $derived([
		{ title: 'Open', items: issues.open },
		{ title: 'Past', items: issues.past },
		{ title: 'Removed', items: issues.removed }
	]);
</script>

<svelte:head><title>Health issues for {issues.animal.name} | Foster Care</title></svelte:head>

<div class="narrow">
	<p class="crumb"><a href="/animals/{issues.animal.id}"><Icon name="back" />{issues.animal.name}</a></p>
	<div class="title-row">
		<h1>Health issues</h1>
		{#if issues.canChange}<a class="button quiet compact" href="/animals/{issues.animal.id}/issues/add"><Icon name="plus" />Add issue</a>{/if}
	</div>
	{#each lists.filter((list) => list.items.length) as list (list.title)}
		<h2 class="list-title">{list.title}</h2>
		<IssueCards animalId={issues.animal.id} issues={list.items} />
	{:else}
		<p class="soft">There are no health issues.</p>
	{/each}
</div>
