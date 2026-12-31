<script lang="ts">
	import { refreshAll } from '$app/navigation';
	import CareRecord from '#lib/components/CareRecord.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Photo from '#lib/components/Photo.svelte';
	import PhotoTiles from '#lib/components/PhotoTiles.svelte';

	let { data } = $props();
	const animal = $derived(data.animal);

	// A new photo usually takes a second or two to prepare. The page looks again until it is ready.
	$effect(() => {
		if (!animal.preparing) return;
		const timer = setTimeout(() => refreshAll().catch(() => {}), 1500);
		return () => clearTimeout(timer);
	});
</script>

<svelte:head><title>{animal.name} | Foster Care</title></svelte:head>

<p class="crumb"><a href="/"><Icon name="back" />Home</a></p>

<article class="profile">
	<div class="portrait">
		{#if animal.photo}
			<a href="/animals/{animal.id}/photos/{animal.photo.id}">
				<Photo photo={animal.photo} shape="own" pixels={1200} />
			</a>
		{:else}
			<Photo photo={null} shape="own" pixels={0} />
		{/if}
	</div>
	<div class="identity">
		<div class="title-row">
			<h1>{animal.name}</h1>
			{#if animal.canChange}
				<a class="button quiet compact" href="/animals/{animal.id}/edit" aria-label="Edit {animal.name}"><Icon name="pencil" />Edit</a>
			{/if}
		</div>
		{#if animal.summary}<p class="summary">{animal.summary}</p>{/if}
		{#if animal.personalLine}<p class="personal-line">“{animal.personalLine}”</p>{/if}
		{#if data.photoProblem}
			<p class="problem" role="alert"><Icon name="alert" /><span>{animal.name} is saved. {data.photoProblem}</span></p>
		{/if}
		{#if animal.details.length}
			<dl class="details">
				{#each animal.details as detail (detail.label)}
					<div><dt>{detail.label}</dt><dd>{detail.value}</dd></div>
				{/each}
			</dl>
		{/if}
		{#if animal.litter}
			<section class="mates" aria-labelledby="mates">
				<h2 id="mates">Littermates</h2>
				<ul>
					{#each animal.litter.mates as mate (mate.id)}
						<li><a href="/animals/{mate.id}"><Photo photo={mate.photo} shape={1} pixels={150} described={false} />{mate.name}</a></li>
					{/each}
				</ul>
			</section>
		{/if}
	</div>
</article>

<CareRecord {animal} care={data.care} filters={data.filters} />

{#if animal.days.length}
	<section class="photos" aria-labelledby="photos">
		<h2 id="photos">Photos</h2>
		<div class="days">
			{#each animal.days as day (day.label)}
				<div class="day">
					<h3>{day.label}</h3>
					<PhotoTiles animalId={animal.id} photos={day.photos} />
				</div>
			{/each}
		</div>
	</section>
{/if}
{#if animal.removed}
	<p class="removed-link"><a href="/animals/{animal.id}/photos/removed">Removed photos ({animal.removed})</a></p>
{/if}

<!-- Tells screen readers without moving the page. -->
<p class="hidden" role="status">{animal.preparing ? 'Preparing photo' : ''}</p>

{#if animal.canChange}
	<div class="reach">
		<a class="button" href="/animals/{animal.id}/updates/add"><Icon name="plus" />Add update</a>
		<a class="button" href="/animals/{animal.id}/photos/add"><Icon name="camera" />Add photo</a>
	</div>
{/if}
