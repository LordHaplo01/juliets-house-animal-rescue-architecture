<script lang="ts">
	import { onMount } from 'svelte';
	import { deserialize, enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import NotSaved from '#lib/components/NotSaved.svelte';
	import Photo from '#lib/components/Photo.svelte';
	import PhotoAdjuster from '#lib/components/PhotoAdjuster.svelte';
	import { type Framing, writeFraming } from '#lib/framing.ts';
	import { explainNotSaved } from '#lib/photo-choice.ts';

	let { data, form } = $props();
	const photo = $derived(data.photo);
	const files = $derived(photo.photo?.sizes.map((item) => ({ ...item, address: `/photos/${photo.id}/${item.size}` })) ?? []);
	const base = $derived(`/animals/${photo.animal.id}`);
	let failure = $state<ReturnType<typeof explainNotSaved>>();
	// Adjusting needs scripts, so it is offered only once they run.
	let ready = $state(false);
	let adjusting = $state(false);
	onMount(() => void (ready = true));

	async function saveFraming(framing: Framing) {
		const body = new FormData();
		body.set('framing', writeFraming(framing));
		try {
			const response = await fetch('?/adjust', {
				method: 'POST',
				headers: { accept: 'application/json', 'x-sveltekit-action': 'true' },
				body
			});
			if (!response.ok && response.status !== 400) return explainNotSaved(response.status);
			const result = deserialize<undefined, { message: string }>(await response.text());
			if (result.type !== 'success') return explainNotSaved(undefined);
		} catch {
			return explainNotSaved(undefined);
		}
		await refreshAll().catch(() => {});
		return undefined;
	}

	$effect(() => {
		if (photo.state !== 'waiting') return;
		const timer = setTimeout(() => refreshAll().catch(() => {}), 1500);
		return () => clearTimeout(timer);
	});
</script>

<svelte:head><title>Photo of {photo.animal.name} | Foster Care</title></svelte:head>

<p class="crumb"><a href={base}><Icon name="back" />{photo.animal.name}</a></p>
<h1 class="hidden">Photo of {photo.animal.name}</h1>

<div class="viewer">
	<figure class={{ removed: photo.removed }}>
		{#if photo.photo}
			<Photo photo={photo.photo} shape="whole" pixels={2000} described={!photo.caption} />
		{:else if photo.state === 'waiting'}
			<p class="unshown waiting" role="status"><Icon name="camera" />Preparing photo</p>
		{:else if photo.state === 'unsupported'}
			<p class="unshown">
				<Icon name="alert" />Photo saved, but it can't be shown yet. To avoid this on an iPhone, open Settings, Camera, Formats, and
				choose Most Compatible.
			</p>
		{:else}
			<p class="unshown"><Icon name="alert" />Photo saved, but it can't be shown yet.</p>
		{/if}
		<figcaption>
			{#if photo.caption}<p class="caption-large">{photo.caption}</p>{/if}
			<p class="soft">{photo.when} · Added by {photo.addedBy}</p>
			{#if photo.pinned}<p class="soft with-icon"><Icon name="pin" />This is {photo.animal.name}'s display photo.</p>{/if}
			{#if photo.removed}<p role="status">This photo is removed. It no longer appears on {photo.animal.name}'s page.</p>{/if}
		</figcaption>
	</figure>

	{#if photo.newer || photo.older}
		<nav class="neighbors" aria-label="Other photos">
			{#if photo.newer}<a href="{base}/photos/{photo.newer}"><Icon name="back" />Newer</a>{:else}<span></span>{/if}
			{#if photo.older}<a href="{base}/photos/{photo.older}">Older<Icon name="next" /></a>{/if}
		</nav>
	{/if}

	{#if failure}<NotSaved {...failure} />{:else if form?.message}<NotSaved text={form.message} />{/if}
	{#if photo.canChange}
		<form
			class="actions"
			method="POST"
			{@attach enhance(() => {
				failure = undefined;
				return async ({ result, update }) => {
					if (result.type === 'error') failure = explainNotSaved(result.status ?? result.error.status);
					else await update({ refreshAll: true });
				};
			})}
		>
			{#if photo.removed}
				<button formaction="?/restore">Restore photo</button>
			{:else}
				{#if photo.pinned}
					<button class="quiet" formaction="?/unpin">Unpin</button>
				{:else if photo.photo}
					<button formaction="?/pin"><Icon name="pin" />Pin as display photo</button>
				{:else if photo.state === 'failed'}
					<button formaction="?/retry">Try again</button>
				{/if}
				{#if photo.photo && ready}
					<button class="quiet" type="button" onclick={() => (adjusting = true)}><Icon name="frame" />Adjust photo</button>
				{/if}
				<button class="quiet" formaction="?/remove">Remove photo</button>
			{/if}
		</form>
	{/if}
</div>

{#if adjusting && photo.photo}
	<PhotoAdjuster
		{files}
		framing={photo.photo.framing}
		save={saveFraming}
		close={() => (adjusting = false)}
	/>
{/if}
