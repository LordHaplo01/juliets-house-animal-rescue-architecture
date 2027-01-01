<script lang="ts">
	import type { PhotoTile } from '#lib/server/foster-care/photos.ts';
	import Icon from './Icon.svelte';
	import Photo from './Photo.svelte';

	/** `add` ends the list with a place to add a photo. */
	let { animalId, photos, add = false }: { animalId: string; photos: PhotoTile[]; add?: boolean } = $props();
</script>

<ul class="tiles">
	{#each photos as item (item.id)}
		<li class="tile">
			<a href="/animals/{animalId}/photos/{item.id}">
				{#if item.photo}
					<Photo photo={item.photo} shape={1} pixels={520} described={!item.caption} />
				{:else if item.state === 'waiting'}
					<span class="unshown waiting"><Icon name="camera" />Preparing photo</span>
				{:else}
					<span class="unshown"><Icon name="alert" />Saved, but it can't be shown yet</span>
				{/if}
				{#if item.caption}<span class="caption">{item.caption}</span>{/if}
				{#if item.pinned}<span class="pinned"><Icon name="pin" />Pinned</span>{/if}
			</a>
		</li>
	{/each}
	{#if add}<li><a class="add-tile" href="/animals/{animalId}/photos/add"><Icon name="plus" />Add<span class="hidden"> a photo</span></a></li>{/if}
</ul>
