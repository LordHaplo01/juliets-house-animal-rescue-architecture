<script lang="ts">
	import AnimalGrid from '#lib/components/AnimalGrid.svelte';
	import AnimalTable from '#lib/components/AnimalTable.svelte';
	import HomePicture from '#lib/components/HomePicture.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import IssueMark from '#lib/components/IssueMark.svelte';
	import Photo from '#lib/components/Photo.svelte';

	let { data } = $props();
	const home = $derived(data.home);
	const lead = $derived(home.animals[0]);
</script>

<svelte:head><title>Home | Foster Care</title></svelte:head>

<div class="title-row wide">
	<h1 class="greeting">Hello, {home.personName}</h1>
	{#if home.canAddAnimal && lead}
		<a class="button quiet compact" href="/animals/new"><Icon name="plus" />Add animal</a>
	{/if}
</div>

{#if lead}
	<section class="lead phone-only" aria-label="Newest photo">
		<a class="lead-link" href="/animals/{lead.id}">
			<!-- Styles show the one that suits the screen. -->
			<Photo photo={lead.photo} shape={0.87} pixels={960} described={false} class="on-phone" />
			<Photo photo={lead.photo} shape={2} pixels={1600} described={false} class="on-computer" />
			<span class="lead-words">
				<strong>{lead.name}</strong>
				<span>{lead.status}</span>
				<IssueMark count={lead.issues.length} />
			</span>
		</a>
		{#if lead.canAddPhoto}
			<a class="round" href="/animals/{lead.id}/photos/add" aria-label="Add a photo of {lead.name}"><Icon name="camera" /></a>
		{/if}
	</section>
	{#if home.animals.length > 1}<div class="phone-only"><AnimalGrid animals={home.animals.slice(1)} /></div>{/if}
	<!-- A large screen compares every animal at once. Styles show one or the other. -->
	<div class="desktop-only"><AnimalTable animals={home.animals} name="Your foster animals" /></div>
{:else if home.canAddAnimal || !home.others.length}
	<section class="welcome" aria-labelledby="empty">
		<HomePicture />
		<h2 id="empty">No animals yet</h2>
		{#if home.canAddAnimal}
			<p>Add your first foster animal. All you need is a name.</p>
			<a class="button" href="/animals/new"><Icon name="plus" />Add animal</a>
		{:else}
			<p>When there are foster animals, you'll find them here.</p>
		{/if}
	</section>
{/if}

{#if home.others.length}
	<section class="others" aria-labelledby="others">
		<h2 id="others">{lead ? 'With other fosters' : 'Foster animals'}</h2>
		<div class="phone-only"><AnimalGrid animals={home.others} /></div>
		<div class="desktop-only"><AnimalTable animals={home.others} name="Animals with other fosters" /></div>
	</section>
{/if}
