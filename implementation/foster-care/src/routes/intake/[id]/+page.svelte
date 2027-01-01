<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import Photo from '#lib/components/Photo.svelte';

	let { data } = $props();
	const intake = $derived(data.intake);
</script>

<svelte:head><title>Intake report | Foster Care</title></svelte:head>

<div class="report-page">
	<p class="crumb"><a href="/intake/past"><Icon name="back" />Past intakes</a></p>
	<h1>Intake report</h1>
	<p class="soft">{intake.when}, added by {intake.recordedBy}</p>
	{#if data.saved}<p class="with-icon saved-note" role="status"><Icon name="check" />Intake saved</p>{/if}
	{#if data.again.length}
		<div class="problem" role="alert">
			<Icon name="alert" />
			<div>
				<p>The intake is saved, but {data.again.length === 1 ? 'a photo is' : 'some photos are'} not. Add {data.again.length === 1 ? 'it' : 'them'} again:</p>
				<ul>
					{#each data.again as photo (`${photo.id} ${photo.place}`)}<li><a href="/animals/{photo.id}/photos/add">Photo {photo.place} of {photo.name}</a></li>{/each}
				</ul>
			</div>
		</div>
	{/if}

	<section class="from-report" aria-labelledby="animals">
		<h2 id="animals">{intake.animals.length === 1 ? 'Animal' : 'Animals'}</h2>
		<ul class="animals">
			{#each intake.animals as animal (animal.id)}
				<li>
					<a class="animal-link" href="/animals/{animal.id}">
						<Photo photo={animal.photo} shape={1} pixels={400} described={false} />
						<strong>{animal.name}</strong>
						<span class="soft">{animal.foster}</span>
					</a>
				</li>
			{/each}
		</ul>
	</section>

	<section class="from-report" aria-labelledby="reported">
		<h2 id="reported">What was reported</h2>
		{#if intake.details.length}
			<dl class="details">
				{#each intake.details as detail (detail.label)}<div><dt>{detail.label}</dt><dd>{detail.value}</dd></div>{/each}
			</dl>
		{/if}
		{#if intake.notes}<h3>General notes</h3><p class="note-text">{intake.notes}</p>{/if}
		{#if intake.description}<h3>Description</h3><p class="note-text">{intake.description}</p>{/if}
		{#if !intake.details.length && !intake.notes && !intake.description}<p class="soft">Nothing was added about where or when.</p>{/if}
		<p class="hint">This shows what was reported at the time. Each animal's details are on its own page, and can be corrected there.</p>
	</section>
	{#if intake.canAdd}<div class="actions"><a class="button quiet" href="/intake">New intake</a></div>{/if}
</div>
