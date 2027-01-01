<script lang="ts">
	import { onMount } from 'svelte';
	import { closest, type Dimensions, type Framing, framingOf, keepOnPhoto, turn, turnedSize, type View, viewOf } from '#lib/framing.ts';
	import FramedPhoto from './FramedPhoto.svelte';
	import Icon from './Icon.svelte';
	import NotSaved from './NotSaved.svelte';

	interface Props {
		files: (Dimensions & { address: string })[];
		framing: Framing;
		/** Returns what went wrong, if anything did. Then this stays open, so nothing is lost. */
		save: (framing: Framing) => Promise<{ text: string; signIn: boolean } | undefined> | undefined;
		close: () => void;
	}
	let { files, framing, save, close }: Props = $props();

	const photo = $derived(files.at(-1) ?? { width: 1, height: 1 });
	// Where it starts. Changes are kept here until they are saved.
	// svelte-ignore state_referenced_locally
	let view = $state<View>(viewOf(framing, photo));
	const chosen = $derived(framingOf(view, photo));
	const side = $derived(turnedSize(photo, view.turns));
	const square = $derived(Math.max(side.width, side.height) / view.zoom);
	let dialog: HTMLDialogElement;
	let stage: HTMLElement;
	let saving = $state(false);
	let failure = $state<{ text: string; signIn: boolean }>();

	onMount(() => dialog.showModal());

	const change = (next: Partial<View>) => (view = keepOnPhoto({ ...view, ...next }, photo));

	/** Distances are parts of the square's width. */
	const move = (right: number, down: number) =>
		change({ x: view.x - (right * square) / side.width, y: view.y - (down * square) / side.height });

	/** What is under the fingers or pointer stays there. The middle of the square is 0, 0. */
	function zoomTo(zoom: number, right = 0, down = 0) {
		const next = Math.min(Math.max(zoom, 1), closest);
		const difference = square - Math.max(side.width, side.height) / next;
		change({ zoom: next, x: view.x + (right * difference) / side.width, y: view.y + (down * difference) / side.height });
	}

	const touching = new Map<number, { x: number; y: number }>();
	const position = (event: MouseEvent) => {
		const { left, top, width } = stage.getBoundingClientRect();
		return { x: (event.clientX - left) / width - 0.5, y: (event.clientY - top) / width - 0.5 };
	};

	function down(event: PointerEvent) {
		if (event.button !== 0 || touching.size === 2) return;
		stage.setPointerCapture(event.pointerId);
		touching.set(event.pointerId, position(event));
	}

	function drag(event: PointerEvent) {
		const before = touching.get(event.pointerId);
		if (!before) return;
		const now = position(event);
		const other = [...touching].find(([id]) => id !== event.pointerId)?.[1];
		touching.set(event.pointerId, now);
		if (!other) return move(now.x - before.x, now.y - before.y);
		// Two fingers move and zoom together.
		const apart = (point: typeof now) => Math.max(Math.hypot(point.x - other.x, point.y - other.y), 0.02);
		move((now.x - before.x) / 2, (now.y - before.y) / 2);
		zoomTo((view.zoom * apart(now)) / apart(before), (now.x + other.x) / 2, (now.y + other.y) / 2);
	}

	const up = (event: PointerEvent) => touching.delete(event.pointerId);

	function wheel(event: WheelEvent) {
		event.preventDefault();
		const { x, y } = position(event);
		zoomTo(view.zoom * Math.exp(-Math.min(Math.max(event.deltaY, -100), 100) / 400), x, y);
	}

	async function done() {
		saving = true;
		failure = await save(chosen);
		saving = false;
		if (!failure) dialog.close();
	}
</script>

<dialog class="adjuster" bind:this={dialog} onclose={close} aria-labelledby="adjust">
	<h2 id="adjust">Adjust photo</h2>
	<p class="soft">Drag to move, and zoom until you like it. Photos fill their frame, so edges may be trimmed, as shown below.</p>
	<div
		class="stage"
		role="presentation"
		bind:this={stage}
		onpointerdown={down}
		onpointermove={drag}
		onpointerup={up}
		onpointercancel={up}
		onwheel={wheel}
	>
		<FramedPhoto {files} framing={chosen} shape="adjusting" pixels={1600} alt="The photo you are adjusting" />
	</div>

	<label class="zoom">
		Zoom
		<input type="range" min="1" max={closest} step="0.05" bind:value={() => view.zoom, (zoom) => zoomTo(zoom)} />
	</label>
	<div class="tools">
		<div role="group" aria-label="Rotate">
			<button class="quiet tool" type="button" aria-label="Rotate left" onclick={() => change(turn(view, -1))}><Icon name="turnLeft" /></button>
			<button class="quiet tool" type="button" aria-label="Rotate right" onclick={() => change(turn(view, 1))}><Icon name="turnRight" /></button>
		</div>
		<!-- Does the same as dragging. -->
		<div role="group" aria-label="Move photo">
			<button class="quiet tool" type="button" aria-label="Move left" onclick={() => move(-0.05, 0)}><Icon name="left" /></button>
			<button class="quiet tool" type="button" aria-label="Move up" onclick={() => move(0, -0.05)}><Icon name="up" /></button>
			<button class="quiet tool" type="button" aria-label="Move down" onclick={() => move(0, 0.05)}><Icon name="down" /></button>
			<button class="quiet tool" type="button" aria-label="Move right" onclick={() => move(0.05, 0)}><Icon name="right" /></button>
		</div>
		<button class="plain" type="button" onclick={() => change({ turns: 0, zoom: 1, x: 0.5, y: 0.5 })}>Reset</button>
	</div>

	<div class="examples">
		<p class="soft">On Home</p>
		<FramedPhoto {files} framing={chosen} shape={0.9} pixels={200} alt="" />
		<FramedPhoto {files} framing={chosen} shape={1.6} pixels={400} alt="" />
	</div>

	{#if failure}<NotSaved {...failure} />{/if}
	<div class="actions">
		<button type="button" disabled={saving} onclick={done}>{saving ? 'Saving…' : 'Use this'}</button>
		<button class="quiet" type="button" disabled={saving} onclick={() => dialog.close()}>Cancel</button>
	</div>
</dialog>
