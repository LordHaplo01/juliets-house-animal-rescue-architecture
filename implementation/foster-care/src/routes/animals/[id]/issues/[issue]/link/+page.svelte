<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import Lines from '#lib/components/Lines.svelte';
	import NotSaved from '#lib/components/NotSaved.svelte';
	import Photo from '#lib/components/Photo.svelte';

	let { data, form } = $props();
	const address = $derived(`/animals/${data.issue.animal.id}/issues/${data.issue.id}`);
</script>

<svelte:head><title>Link updates | Foster Care</title></svelte:head>

<div class="narrow">
	<p class="crumb"><a href={address}><Icon name="back" />{data.issue.title}</a></p>
	<h1>Which updates are about this?</h1>
	{#if form?.message}<NotSaved text={form.message} />{/if}
	{#if data.choices.length}
		<form method="POST">
			<ul class="entries">
				{#each data.choices as choice (choice.id)}
					<li>
						<label class="link-choice">
							<input type="checkbox" name="update" value={choice.id} checked={choice.linked} />
							<span class="link-words">
								<span class="soft">{choice.when}</span>
								<Lines lines={choice.lines} note={choice.note} />
								{#if choice.photos.length}<span class="line">{choice.photos.length} {choice.photos.length === 1 ? 'photo' : 'photos'}</span>{/if}
							</span>
							{#if choice.photos[0]?.photo}<Photo photo={choice.photos[0].photo} shape={1} pixels={180} />{/if}
						</label>
						<input type="hidden" name="listed" value={choice.id} />
					</li>
				{/each}
			</ul>
			<div class="actions">
				<button>Save</button>
				<a class="button quiet" href={address}>Cancel</a>
			</div>
		</form>
	{:else}
		<p class="soft">There are no saved updates yet.</p>
	{/if}
</div>
