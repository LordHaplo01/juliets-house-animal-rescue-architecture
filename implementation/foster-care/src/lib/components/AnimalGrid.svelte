<script lang="ts">
	import type { AnimalCard } from '#lib/server/foster-care/home.ts';
	import Icon from './Icon.svelte';
	import IssueMark from './IssueMark.svelte';
	import Photo from './Photo.svelte';

	let { animals }: { animals: AnimalCard[] } = $props();
</script>

<ul class="animals">
	{#each animals as animal (animal.id)}
		<li class="animal">
			<a class="animal-link" href="/animals/{animal.id}">
				<Photo photo={animal.photo} shape={1} pixels={520} described={false} />
				<strong>{animal.name}</strong>
				<span class="soft">{animal.status}</span>
				<IssueMark count={animal.issues.length} />
			</a>
			{#if animal.canAddPhoto}
				<a class="round" href="/animals/{animal.id}/photos/add" aria-label="Add a photo of {animal.name}"><Icon name="camera" /></a>
			{/if}
		</li>
	{/each}
</ul>
