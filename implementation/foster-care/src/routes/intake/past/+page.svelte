<script lang="ts">
	let { data } = $props();
</script>

<svelte:head><title>Past intakes | Foster Care</title></svelte:head>

<div class="report-page">
	<div class="title-row">
		<h1>Past intakes</h1>
		{#if data.canAddIntake}<a class="button quiet" href="/intake">New intake</a>{/if}
	</div>
	<ul class="entries">
		{#each data.intakes as intake (intake.id)}
			<li>
				<a class="entry" href="/intake/{intake.id}">
					<strong>{intake.animals.join(', ')}</strong>
					{#if intake.where}<span class="line">{intake.where}</span>{/if}
					<span class="line soft">{intake.when}, added by {intake.recordedBy}</span>
				</a>
			</li>
		{:else}
			<li><p class="entry soft">No intakes yet.</p></li>
		{/each}
	</ul>
</div>
