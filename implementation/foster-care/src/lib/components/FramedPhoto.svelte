<script lang="ts">
	import { type Dimensions, type Framing, turnedSize, visibleBox } from '#lib/framing.ts';

	interface Props {
		/** The same photo in one or more sizes, smallest first. */
		files: (Dimensions & { address: string })[];
		framing: Framing;
		/** Width divided by height. "own" follows the chosen area, within reason. "whole" shows all of the photo. "adjusting" is a square around all of the chosen area. */
		shape: number | 'own' | 'whole' | 'adjusting';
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
			: shape === 'adjusting'
				? visibleBox(framing, photo, 1, true)
				: visibleBox(framing, photo, shape === 'own' ? Math.min(Math.max(own, 0.75), 2) : shape)
	);
	// Everything is drawn 100 units wide.
	const unit = $derived(100 / box.width);
	const tall = $derived(box.height * unit);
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
	preserveAspectRatio={typeof shape === 'number' ? 'xMidYMid slice' : undefined}
	role={alt ? 'img' : undefined}
	aria-label={alt || undefined}
	aria-hidden={alt ? undefined : 'true'}
	focusable="false"
>
	<g transform="scale({unit}) translate({-box.x} {-box.y}) {turned}">
		<image href={file.address} width={photo.width} height={photo.height} preserveAspectRatio="none" />
	</g>
</svg>
