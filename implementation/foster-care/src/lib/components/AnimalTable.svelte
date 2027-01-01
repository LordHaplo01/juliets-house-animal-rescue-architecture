<script lang="ts">
	import type { AnimalCard } from '#lib/server/foster-care/home.ts';
	import Icon from './Icon.svelte';
	import IssueMark from './IssueMark.svelte';
	import Photo from './Photo.svelte';

	let { animals, name }: { animals: AnimalCard[]; name: string } = $props();
	const canAdd = $derived(animals.some((animal) => animal.canAddPhoto || animal.canAddUpdate));
</script>

<!-- A phone has room for the name, the latest update, and how many issues are open. -->
<table class="animal-table">
	<caption class="hidden">{name}</caption>
	<thead>
		<tr>
			<th scope="col">Animal</th>
			<th scope="col" class="not-on-phone">Last weight</th>
			<th scope="col" class="not-on-phone">Change</th>
			<th scope="col">Latest update</th>
			<th scope="col" class="not-on-phone">Open issues</th>
			{#if canAdd}<th scope="col"><span class="hidden">Add</span></th>{/if}
		</tr>
	</thead>
	<tbody>
		{#each animals as animal (animal.id)}
			<tr>
				<th scope="row">
					<a class="row-link" href="/animals/{animal.id}"><Photo photo={animal.photo} shape={1} pixels={130} described={false} />{animal.name}</a>
				</th>
				<td class="not-on-phone">{#if animal.weight}<strong>{animal.weight.text}</strong> <span class="soft">{animal.weight.when}</span>{:else}<span class="soft">None yet</span>{/if}</td>
				<td class="not-on-phone">{animal.weight?.change ?? ''}</td>
				<td>{animal.status}<span class="phone-only"><IssueMark count={animal.issues.length} /></span></td>
				<td class="not-on-phone">
					{#each animal.issues.slice(0, 2) as issue (issue.id)}<a class="issue-link" href="/animals/{animal.id}/issues/{issue.id}">{issue.title}</a>{/each}
					{#if animal.issues.length > 2}<span class="soft">and {animal.issues.length - 2} more</span>{/if}
				</td>
				{#if canAdd}
					<td class="row-actions">
						{#if animal.canAddUpdate}<a href="/animals/{animal.id}/updates/add" aria-label="Add an update for {animal.name}"><Icon name="plus" /></a>{/if}
						{#if animal.canAddPhoto}<a href="/animals/{animal.id}/photos/add" aria-label="Add a photo of {animal.name}"><Icon name="camera" /></a>{/if}
					</td>
				{/if}
			</tr>
		{/each}
	</tbody>
</table>
