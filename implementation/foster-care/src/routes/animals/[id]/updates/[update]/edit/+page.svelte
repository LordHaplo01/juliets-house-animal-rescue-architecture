<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import UpdateForm from '#lib/components/UpdateForm.svelte';

	let { data, form } = $props();
	const base = $derived(`/animals/${data.start.animal.id}/updates/${data.id}`);
</script>

<svelte:head><title>Edit update for {data.start.animal.name} | Foster Care</title></svelte:head>

<div class="narrow">
	<UpdateForm
		start={data.start}
		result={form}
		title="Edit update for"
		correcting={true}
		maximumMegabytes={data.maximumMegabytes}
		photoKey={data.photoKey}
		cancel="/animals/{data.start.animal.id}"
	/>
	<section class="other-changes" aria-label="Other changes">
		<a class="button quiet" href="{base}/move"><Icon name="right" />Wrong animal?</a>
		<form method="POST" action="{base}?/remove"><button class="quiet">Remove this update</button></form>
	</section>
</div>
