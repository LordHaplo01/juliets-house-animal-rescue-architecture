<script lang="ts">
	import type { ShownPhoto } from '#lib/server/foster-care/photos.ts';
	import FramedPhoto from './FramedPhoto.svelte';

	interface Props {
		photo: ShownPhoto | null;
		/** Width divided by height, "own" for the shape of the chosen area, or "whole" for all of the photo. */
		shape: number | 'own' | 'whole';
		/** About how many pixels wide it appears on a sharp screen. */
		pixels: number;
		/** False when the words beside the photo already say what it is. */
		described?: boolean;
		class?: string;
	}
	let { photo, shape, pixels, described = true, class: name }: Props = $props();
	const files = $derived(photo?.sizes.map((item) => ({ ...item, address: `/photos/${photo.id}/${item.size}` })) ?? []);
	const largest = $derived(files.at(-1));
</script>

{#if photo && largest && shape === 'whole' && photo.framing.turns === 0}
	<!-- An ordinary picture, so it can be saved from the browser. -->
	<img class="photo" src={largest.address} width={largest.width} height={largest.height} alt={described ? photo.alt : ''} decoding="async" />
{:else if photo && largest}
	<FramedPhoto {files} framing={photo.framing} {shape} {pixels} alt={described ? photo.alt : ''} class={name} />
{:else}
	<!-- No photo yet. Decoration only. -->
	<svg class={['photo', 'no-photo', name]} viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
		<rect class="wall" width="100" height="100" />
		<g class="paw">
			<ellipse cx="50" cy="60" rx="14" ry="11.5" />
			<ellipse cx="31" cy="49" rx="5.5" ry="7.5" transform="rotate(-28 31 49)" />
			<ellipse cx="43" cy="38" rx="5.5" ry="8" transform="rotate(-8 43 38)" />
			<ellipse cx="57" cy="38" rx="5.5" ry="8" transform="rotate(8 57 38)" />
			<ellipse cx="69" cy="49" rx="5.5" ry="7.5" transform="rotate(28 69 49)" />
		</g>
	</svg>
{/if}
