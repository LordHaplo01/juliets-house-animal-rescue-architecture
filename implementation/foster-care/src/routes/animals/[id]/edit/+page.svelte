<script lang="ts">
	import AnimalForm from '#lib/components/AnimalForm.svelte';

	let { data, form } = $props();
</script>

<svelte:head><title>Edit {data.start.name} | Foster Care</title></svelte:head>

<div class="narrow">
	<h1>Edit {data.start.name}</h1>
	<AnimalForm start={data.start} species={data.species} sexes={data.sexes} result={form} save="Save" cancel="/animals/{data.id}" />
</div>
