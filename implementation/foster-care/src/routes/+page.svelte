<script lang="ts">
	import AnimalCards from '#lib/components/AnimalCards.svelte';
	import AnimalTable from '#lib/components/AnimalTable.svelte';
	import HomePicture from '#lib/components/HomePicture.svelte';
	import Icon from '#lib/components/Icon.svelte';

	let { data } = $props();
	const home = $derived(data.home);
	/** With more of their own animals than this, a person sees the table. */
	const mostCards = 8;
</script>

<svelte:head><title>Your fosters | Foster Care</title></svelte:head>

<div class="title-row page-title">
	<h1>Your fosters</h1>
	{#if home.canAddAnimal && (home.animals.length || home.needsFoster.length)}
		<a class="button quiet" href="/animals/new">Add animal</a>
	{/if}
</div>

{#if home.needsFoster.length}
	<section class="needs-foster" aria-labelledby="needs-foster">
		<h2 id="needs-foster">Needs a foster</h2>
		<AnimalTable animals={home.needsFoster} name="Animals that need a foster" assign />
	</section>
{/if}

{#if home.animals.length}
	<div class={['home', home.recent.length && 'with-recent']}>
		{#if home.animals.length > mostCards}
			<AnimalTable animals={home.animals} name="Your foster animals" />
		{:else}
			<AnimalCards animals={home.animals} />
		{/if}
		{#if home.recent.length}
			<!-- Only for wide screens. Everything here is also on the animals' own pages. -->
			<section class="recent" aria-labelledby="recent">
				<h2 id="recent">Recent activity</h2>
				<ul class="entries">
					{#each home.recent as item (item.id)}
						<li class="entry"><strong>{item.name}</strong> {item.text}<span class="line soft">{item.when}</span></li>
					{/each}
				</ul>
			</section>
		{/if}
	</div>
{:else if !home.needsFoster.length && (home.canAddAnimal || !home.others.length)}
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
		<h2 id="others">{!home.animals.length ? 'Foster animals' : home.others.some((animal) => animal.needsFoster) ? 'Other animals' : 'With other fosters'}</h2>
		<AnimalTable animals={home.others} name="Other animals" />
	</section>
{/if}
