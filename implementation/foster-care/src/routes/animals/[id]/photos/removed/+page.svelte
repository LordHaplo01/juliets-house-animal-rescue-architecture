<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import PhotoTiles from '#lib/components/PhotoTiles.svelte';

	let { data } = $props();
</script>

<svelte:head><title>Removed photos of {data.name} | Foster Care</title></svelte:head>

<p class="crumb"><a href="/animals/{data.id}"><Icon name="back" />{data.name}</a></p>
<h1>Removed photos</h1>
{#if data.photos.length}
	<p class="soft">Open a photo to restore it.</p>
	<div class="photos-alone"><PhotoTiles animalId={data.id} photos={data.photos} /></div>
{:else}
	<p class="soft">There are no removed photos.</p>
{/if}
