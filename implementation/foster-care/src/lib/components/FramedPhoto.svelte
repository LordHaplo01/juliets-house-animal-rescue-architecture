<script lang="ts">
	import { type Dimensions, type Framing, turnedSize, visibleBox } from '#lib/framing.ts';

	interface Props {
		/** The same photo in one or more sizes, smallest first. */
		files: (Dimensions & { address: string })[];
		framing: Framing;
		/** Width divided by height. "own" follows the chosen area, within reason. "whole" shows all of the photo. */
		shape: number | 'own' | 'whole';
		/** About how many pixels wide it appears, so a fitting file is used. */
		pixels: number;
		/** Blank for decoration beside words that already say what it is. */
		alt: string;
		class?: string;
	}
	let { files, framing, shape, pixels, alt, class: name = '' }: Props = $props();

	const photo = $derived(files.at(-1) ?? { address: '', width: 1, height: 1 });
	const side = $derived(turnedSize(photo, framing.turns));
	const own = $derived((framing.width * side.width) / (framing.height * side.height));
	const box = $derived(
		shape === 'whole'
			? { x: 0, y: 0, ...side }
			: visibleBox(framing, photo, shape === 'own' ? Math.min(Math.max(own, 0.75), 2) : shape)
	);
	// Everything is drawn 100 units wide, so the backdrop is equally soft at every size.
	const unit = $derived(100 / box.width);
	const tall = $derived(box.height * unit);
	const covered = $derived(box.width <= side.width * 1.001 && box.height <= side.height * 1.001);
	const file = $derived(files.find((item) => turnedSize(item, framing.turns).width * (box.width / side.width) >= pixels) ?? photo);
	/** Moves the turned photo back to where its top left corner belongs. */
	const turned = $derived(
		['', `translate(${photo.height} 0) rotate(90)`, `translate(${photo.width} ${photo.height}) rotate(180)`, `translate(0 ${photo.width}) rotate(-90)`][
			framing.turns
		]
	);
</script>

<!-- Attributes place the photo, because the security policy doesn't allow styles written into the page. -->
<svg
	class={['photo', name]}
	viewBox="0 0 100 {tall}"
	role={alt ? 'img' : undefined}
	aria-label={alt || undefined}
	aria-hidden={alt ? undefined : 'true'}
	focusable="false"
>
	{#if shape !== 'whole'}
		{#if !covered}
			<image class="backdrop" href={files[0]?.address} x="-15" y={tall * -0.15} width="130" height={tall * 1.3} preserveAspectRatio="xMidYMid slice" />
		{/if}
	{/if}
	<g transform="scale({unit}) translate({-box.x} {-box.y}) {turned}">
		<image href={file.address} width={photo.width} height={photo.height} preserveAspectRatio="none" />
	</g>
</svg>
