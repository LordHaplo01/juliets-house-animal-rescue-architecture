<script lang="ts">
	import IntakeForm from '#lib/components/IntakeForm.svelte';

	let { data, form } = $props();
</script>

<svelte:head><title>New intake | Foster Care</title></svelte:head>

<div class="title-row page-title">
	<h1>New intake</h1>
	<a class="button quiet" href="/intake/past">Past intakes</a>
</div>
<IntakeForm start={data.start} result={form} assistant={data.assistant} maximumMegabytes={data.maximumMegabytes} />
