<script lang="ts">
	import type { ChosenPhotos } from '#lib/chosen-photos.svelte.ts';
	import Icon from './Icon.svelte';

	interface Props {
		photos: ChosenPhotos;
		/** What is already saved, such as "update" */
		saved: string;
		again: () => void;
		next: string;
	}
	let { photos, saved, again, next }: Props = $props();
</script>

<!-- What was typed is saved and can't be sent twice from here. -->
<p class="with-icon saved-note" role="status"><Icon name="check" />Your {saved} is saved.</p>
<ul class="chosen">
	{#each photos.list as photo, index (photo.key)}
		<li>
			<img src={photo.address} alt="Chosen photo {index + 1}" />
			<div>
				{#if photo.state === 'saved'}<p class="with-icon"><Icon name="check" />Saved</p>
				{:else if photo.state === 'not saved'}<p class="field-problem" role="alert"><Icon name="alert" />{photo.problem}</p>
				{:else}<p class="soft">Saving…</p>{/if}
			</div>
		</li>
	{/each}
</ul>
<div class="actions">
	<button type="button" disabled={photos.saving} onclick={again}>{photos.saving ? 'Saving photos…' : 'Try the photos again'}</button>
	<a class="button quiet" href={next}>Continue without them</a>
</div>
