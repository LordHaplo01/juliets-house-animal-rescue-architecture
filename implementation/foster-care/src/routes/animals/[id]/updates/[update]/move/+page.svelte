<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import Lines from '#lib/components/Lines.svelte';
	import NotSaved from '#lib/components/NotSaved.svelte';
	import Photo from '#lib/components/Photo.svelte';
	import type { MoveChoice } from '#lib/server/foster-care/updates.ts';

	let { data, form } = $props();
	const update = $derived(data.update);
	const base = $derived(`/animals/${update.animal.id}/updates/${update.id}`);
</script>

{#snippet animal(choice: MoveChoice)}
	<Photo photo={choice.photo} shape={1} pixels={400} described={false} />
	<strong>{choice.name}</strong>
	<span class="soft">{choice.weight ?? 'No weight recorded'}</span>
{/snippet}

<svelte:head><title>Move an update | Foster Care</title></svelte:head>

<div class="narrow">
	{#if form?.message}<NotSaved text={form.message} />{/if}
	{#if data.chosen}
		<h1>Move this to {data.chosen.name}?</h1>
		<div class="move">
			<div class="move-animal"><span class="soft">From</span>{@render animal(data.from)}</div>
			<Icon name="right" />
			<div class="move-animal"><span class="soft">To</span>{@render animal(data.chosen)}</div>
		</div>
		<div class="saved-lines"><Lines lines={update.lines} note={update.note} /></div>
		<p class="soft">
			{update.when} · Recorded by {update.recordedBy}
			{#if update.photos.length}· {update.photos.length} {update.photos.length === 1 ? 'photo' : 'photos'}{/if}
		</p>
		<p class="hint">Everything in this update moves. Both histories show the move.</p>
		{#if update.issues.length}
			<p class="message-line">
				It will no longer be linked to {update.issues.map((issue) => `“${issue.title}”`).join(' and ')}, because {update.issues.length === 1 ? 'that issue belongs' : 'those issues belong'} to {update.animal.name}.
			</p>
		{/if}
		<form class="actions" method="POST">
			<input type="hidden" name="to" value={data.chosen.id} />
			<input type="hidden" name="version" value={update.version} />
			<button>Move to {data.chosen.name}</button>
			<a class="button quiet" href="{base}/move">Choose another</a>
		</form>
	{:else}
		<h1>Which animal is this for?</h1>
		<p class="soft">It is saved for {update.animal.name} now.</p>
		{#if data.choices.length}
			<ul class="animals">
				{#each data.choices as choice (choice.id)}
					<li class="animal"><a class="animal-link" href="{base}/move?to={choice.id}">{@render animal(choice)}</a></li>
				{/each}
			</ul>
		{:else}
			<p>There is no other animal that you can edit.</p>
		{/if}
		<div class="actions"><a class="button quiet" href="{base}/edit">Cancel</a></div>
	{/if}
</div>
