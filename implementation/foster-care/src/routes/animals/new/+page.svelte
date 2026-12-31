<script lang="ts">
	import AnimalForm from '#lib/components/AnimalForm.svelte';

	let { data, form } = $props();
</script>

<svelte:head><title>Add animal | Foster Care</title></svelte:head>

<div class="narrow">
	<h1>Who's joining you?</h1>
	<AnimalForm {...data} result={form} save="Add animal" cancel="/" />
</div>
