<script lang="ts">
	import { refreshAll } from '$app/navigation';
	import CareHistory from '#lib/components/CareHistory.svelte';
	import CareLatest from '#lib/components/CareLatest.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import IssueSection from '#lib/components/IssueSection.svelte';
	import Photo from '#lib/components/Photo.svelte';
	import PhotoTiles from '#lib/components/PhotoTiles.svelte';

	let { data } = $props();
	const animal = $derived(data.animal);
	const base = $derived(`/animals/${animal.id}`);

	// A new photo usually takes a second or two to prepare. The page looks again until it is ready.
	$effect(() => {
		if (!animal.preparing) return;
		const timer = setTimeout(() => refreshAll().catch(() => {}), 1500);
		return () => clearTimeout(timer);
	});
</script>

<svelte:head><title>{animal.name} | Foster Care</title></svelte:head>

<div class="page-top">
	<p class="crumb"><a href="/"><Icon name="back" />Animals</a></p>
	<h1>{animal.name}</h1>
	{#if animal.canChange}
		<a class="edit-link" href="{base}/edit" aria-label="Edit {animal.name}">Edit</a>
		<div class="page-actions">
			<!-- On a phone, the other two are at the bottom of the screen. -->
			<a class="button quiet not-on-phone" href="{base}/photos/add">Add photo</a>
			<a class="button quiet" href="{base}/issues/add">Report a health issue</a>
			<a class="button not-on-phone" href="{base}/updates/add">Add update</a>
		</div>
	{/if}
</div>
{#if data.photoProblem}
	<p class="problem" role="alert"><Icon name="alert" /><span>{animal.name} is saved. {data.photoProblem}</span></p>
{/if}

<div class="animal-page">
	<article class="profile" aria-label="About {animal.name}">
		<div class="portrait">
			{#if animal.photo}
				<a href="{base}/photos/{animal.photo.id}"><Photo photo={animal.photo} shape={0.8} pixels={900} /></a>
			{:else}
				<Photo photo={null} shape={0.8} pixels={0} />
			{/if}
		</div>
		<div class="identity">
			{#if animal.personalLine}<p class="personal-line">“{animal.personalLine}”</p>{/if}
			{#if animal.details.length || animal.canChange}
				<dl class="about">
					{#if !animal.ageKnown && animal.canChange}<dt>Age</dt><dd><a href="{base}/edit">Add an estimate</a></dd>{/if}
					{#each animal.details as detail (detail.label)}<dt>{detail.label}</dt><dd>{detail.value}</dd>{/each}
				</dl>
			{/if}
			{#if animal.fosterChange}<p><a class="foster-link" href="{base}/foster">{animal.fosterChange}</a></p>{/if}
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

	<div class="measurements">
		{#if data.issues.open.length}<IssueSection issues={data.issues} />{/if}
		<CareLatest {animal} care={data.care} weights={data.weights} />
		{#if !data.issues.open.length}<IssueSection issues={data.issues} />{/if}
		<div class="photos-column">
			{#if animal.photos.length || animal.canChange}
				<section class="photos" aria-labelledby="photos">
					<div class="title-row">
						<h2 id="photos">Photos</h2>
						{#if animal.photos.length}<span class="soft">{animal.photos.length}</span>{/if}
					</div>
					<PhotoTiles animalId={animal.id} photos={animal.photos} add={animal.canChange} />
				</section>
			{/if}
			{#if animal.removed}
				<p class="removed-link"><a href="{base}/photos/removed">Removed photos ({animal.removed})</a></p>
			{/if}
		</div>
	</div>

	<div class="side-column">
		<div class="history-column"><CareHistory {animal} care={data.care} filters={data.filters} /></div>
	</div>
</div>

<!-- Tells screen readers without moving the page. -->
<p class="hidden" role="status">{animal.preparing ? 'Preparing photo' : ''}</p>

{#if animal.canChange}
	<div class="reach phone-only">
		<a class="button" href="{base}/updates/add"><Icon name="plus" />Add update</a>
		<a class="button quiet" href="{base}/photos/add"><Icon name="camera" />Add photo</a>
	</div>
{/if}
