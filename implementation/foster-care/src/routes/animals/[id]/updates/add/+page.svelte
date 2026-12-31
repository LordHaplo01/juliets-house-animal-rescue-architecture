<script lang="ts">
	import UpdateForm from '#lib/components/UpdateForm.svelte';

	let { data, form } = $props();
</script>

<svelte:head><title>Add update for {data.start.animal.name} | Foster Care</title></svelte:head>

<div class="narrow">
	<UpdateForm
		start={data.start}
		result={form}
		title="New update for"
		correcting={false}
		wanted={data.wanted}
		maximumMegabytes={data.maximumMegabytes}
		photoKey={data.photoKey}
		cancel="/animals/{data.start.animal.id}"
	/>
</div>
