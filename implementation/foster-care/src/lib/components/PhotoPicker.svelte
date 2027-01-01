<script lang="ts">
	import { onMount } from 'svelte';
	import type { ChosenPhotos } from '#lib/chosen-photos.svelte.ts';
	import { acceptedPhotos } from '#lib/photo-choice.ts';
	import Icon from './Icon.svelte';

	interface Props {
		photos: ChosenPhotos;
		maximumMegabytes: number;
		/** For the one photo that can be added without scripts. Without a key, there is no such photo. */
		photoKey?: string;
		/** What the photos are of, when a page has several of these */
		of?: string;
	}
	let { photos, maximumMegabytes, photoKey, of }: Props = $props();
	let ready = $state(false);

	onMount(() => {
		ready = true;
		return () => photos.release();
	});
</script>

{#if photos.list.length}
	<ul class="chosen">
		{#each photos.list as photo, index (photo.key)}
			<li>
				<img src={photo.address} alt="Chosen photo {index + 1}{of ? ` of ${of}` : ''}" />
				<div>
					<label class="field small">Caption <input bind:value={photo.caption} maxlength="200" placeholder="Optional" autocomplete="off" /></label>
					<button class="plain" type="button" onclick={() => photos.takeOff(photo)}>Don't add<span class="hidden"> photo {index + 1}{of ? ` of ${of}` : ''}</span></button>
				</div>
			</li>
		{/each}
	</ul>
{/if}
{#if photos.notice}<p class="field-problem" role="alert"><Icon name="alert" />{photos.notice}</p>{/if}
{#if ready}
	<div class="sources more">
		<label class="source">
			<input type="file" accept={acceptedPhotos} multiple onchange={(event) => photos.choose(event.currentTarget, maximumMegabytes)} />
			<Icon name="camera" />{photos.list.length ? 'Add more photos' : 'Add photos'}{#if of}<span class="hidden"> of {of}</span>{/if}
		</label>
	</div>
{/if}
{#if photoKey}
	<input type="hidden" name="photoCount" value={photos.list.length} />
	<noscript>
		<input type="hidden" name="photoKey" value={photoKey} />
		<label class="field">Photo (optional) <input type="file" name="photo" accept={acceptedPhotos} /></label>
	</noscript>
{/if}
