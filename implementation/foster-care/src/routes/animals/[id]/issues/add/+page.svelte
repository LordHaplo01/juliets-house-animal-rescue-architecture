<script lang="ts">
	import IssueForm from '#lib/components/IssueForm.svelte';

	let { data, form } = $props();
	const animal = $derived(`/animals/${data.animal.id}`);
</script>

<svelte:head><title>Add health issue for {data.animal.name} | Foster Care</title></svelte:head>

<div class="narrow">
	<h1>New health issue for {data.animal.name}</h1>
	<IssueForm start={data.start} result={form} photo={data.photo} {animal} cancel={animal} />
</div>
