<script lang="ts">
	import type { UpdateForm } from '#lib/server/foster-care/updates.ts';
	import Photo from './Photo.svelte';

	let { animal, title }: { animal: UpdateForm['animal']; title: string } = $props();
</script>

<!-- Stays at the top while scrolling, so it is always clear which animal this is. -->
<div class="which">
	<Photo photo={animal.photo} shape={1} pixels={180} described={false} />
	<h1><span class="soft">{title}</span> {animal.name}</h1>
</div>
