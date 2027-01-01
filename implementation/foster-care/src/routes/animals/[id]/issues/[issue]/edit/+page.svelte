<script lang="ts">
	import IssueForm from '#lib/components/IssueForm.svelte';

	let { data, form } = $props();
</script>

<svelte:head><title>Edit health issue | Foster Care</title></svelte:head>

<div class="narrow">
	<h1>Edit health issue</h1>
	<IssueForm start={data.start} result={form} animal={data.animal} cancel={data.address} />
</div>
