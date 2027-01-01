<script lang="ts">
	import { refreshAll } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import Lines from '#lib/components/Lines.svelte';
	import NotSaved from '#lib/components/NotSaved.svelte';
	import PhotoTiles from '#lib/components/PhotoTiles.svelte';
	import UrgentCall from '#lib/components/UrgentCall.svelte';
	import WhichAnimal from '#lib/components/WhichAnimal.svelte';

	let { data, form } = $props();
	const update = $derived(data.update);
	const base = $derived(`/animals/${update.animal.id}/updates/${update.id}`);
	let closed = $state(false);

	$effect(() => {
		if (!update.photos.some((photo) => photo.state === 'waiting')) return;
		const timer = setTimeout(() => refreshAll().catch(() => {}), 1500);
		return () => clearTimeout(timer);
	});
</script>

<svelte:head><title>Update for {update.animal.name} | Foster Care</title></svelte:head>

<div class="narrow">
	<WhichAnimal animal={update.animal} title={data.saved && !update.removed ? 'Saved for' : 'Update for'} />
	{#if form?.message}<NotSaved text={form.message} />{/if}
	{#if data.photoProblem}<NotSaved text="Your update is saved. {data.photoProblem}" />{/if}
	{#if update.removed}<p class="message-line" role="status">This update is removed. It no longer counts for {update.animal.name}.</p>{/if}
	{#if update.movedTo}
		<p class="message-line">This update was moved to <a href="/animals/{update.movedTo.id}">{update.movedTo.name}</a>.</p>
	{/if}

	<div class="saved-lines"><Lines lines={update.lines} note={update.note} /></div>
	{#if update.photos.length}<div class="photos-alone"><PhotoTiles animalId={update.animal.id} photos={update.photos} /></div>{/if}
	<p class="soft">{update.when} · Recorded by {update.recordedBy}</p>
	{#if update.issues.length}
		<p>
			About {#each update.issues as issue, index (issue.id)}{index ? ', ' : ''}<a href="/animals/{update.animal.id}/issues/{issue.id}">{issue.title}</a>{/each}
		</p>
	{/if}
	{#if update.movedFrom}<p class="soft">Moved from <a href="/animals/{update.movedFrom.id}">{update.movedFrom.name}</a></p>{/if}

	<div class="actions">
		{#if update.canChange && update.removed}
			<form method="POST" action="?/restore"><button>Restore update</button></form>
		{:else if update.canChange}
			<a class="button" href="{base}/edit"><Icon name="pencil" />Edit</a>
		{/if}
		<a class="button quiet" href="/animals/{update.animal.id}">{data.saved ? 'Done' : `Back to ${update.animal.name}`}</a>
	</div>

	{#if update.earlier.length}
		<section class="earlier" id="earlier" aria-labelledby="earlier-title">
			<h2 id="earlier-title">Earlier versions</h2>
			<ul class="entries">
				{#each update.earlier as version (version.id)}
					<li>
						<div class="entry">
							<span class="soft">{version.when}</span>
							<Lines lines={version.lines} note={version.note} />
							<span class="soft">Changed by {version.changedBy}, {version.changedWhen}</span>
						</div>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>

{#if data.saved && update.contacts.length && !closed}
	<UrgentCall contacts={update.contacts} progress="saved" close={() => (closed = true)} />
{/if}
