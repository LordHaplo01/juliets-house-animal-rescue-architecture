/**
 * How a photo is turned and which part of it matters. The photo itself never changes.
 * The photo always fills its frame, with the chosen area in the middle. A frame with
 * another shape shows more of the photo around the area. The area is trimmed only where
 * the photo has no more to show.
 */
export interface Framing {
	/** Quarter turns to the right */
	turns: number;
	/** The chosen area, as parts of the turned photo's width and height */
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface Dimensions {
	width: number;
	height: number;
}

export interface Box extends Dimensions {
	x: number;
	y: number;
}

/** Until someone chooses, a frame shows the middle of the photo. */
export const wholePhoto: Framing = { turns: 0, x: 0, y: 0, width: 1, height: 1 };

export const closest = 5;

const clamp = (value: number, least: number, most: number) => Math.min(Math.max(value, least), Math.max(least, most));

/** The photo's size after its quarter turns */
export const turnedSize = ({ width, height }: Dimensions, turns: number): Dimensions =>
	turns % 2 ? { width: height, height: width } : { width, height };

/** Where along one side a window goes: around the chosen part, but on the photo as far as possible. */
const place = (start: number, length: number, window: number, side: number) =>
	window >= side ? (side - window) / 2 : clamp(start + length / 2 - window / 2, 0, side - window);

/**
 * The part of the turned photo to show in a shape (width divided by height). It never
 * reaches past the photo, except while adjusting, where all of the chosen area is shown.
 */
export function visibleBox(framing: Framing, photo: Dimensions, shape: number, adjusting = false): Box {
	const side = turnedSize(photo, framing.turns);
	const area = { width: framing.width * side.width, height: framing.height * side.height };
	const wanted = Math.max(area.width, area.height * shape);
	const width = adjusting ? wanted : Math.min(wanted, side.width, side.height * shape);
	const height = width / shape;
	return {
		x: place(framing.x * side.width, area.width, width, side.width),
		y: place(framing.y * side.height, area.height, height, side.height),
		width,
		height
	};
}

/** What someone does while adjusting: turn, zoom, and move the middle of a square. */
export interface View {
	turns: number;
	/** 1 shows the whole photo. */
	zoom: number;
	/** The middle of the square, as parts of the turned photo */
	x: number;
	y: number;
}

/** Keeps the square on the photo. Where the photo is smaller than the square, it stays in the middle. */
export function keepOnPhoto(view: View, photo: Dimensions): View {
	const side = turnedSize(photo, view.turns);
	const zoom = clamp(view.zoom, 1, closest);
	const half = Math.max(side.width, side.height) / zoom / 2;
	const middle = (value: number, length: number) => (half * 2 >= length ? 0.5 : clamp(value, half / length, 1 - half / length));
	return { turns: view.turns, zoom, x: middle(view.x, side.width), y: middle(view.y, side.height) };
}

export function framingOf(view: View, photo: Dimensions): Framing {
	const { turns, zoom, x, y } = keepOnPhoto(view, photo);
	const side = turnedSize(photo, turns);
	const square = Math.max(side.width, side.height) / zoom;
	const width = Math.min(1, square / side.width);
	const height = Math.min(1, square / side.height);
	return { turns, x: clamp(x - width / 2, 0, 1 - width), y: clamp(y - height / 2, 0, 1 - height), width, height };
}

export function viewOf(framing: Framing, photo: Dimensions): View {
	const side = turnedSize(photo, framing.turns);
	const square = Math.max(framing.width * side.width, framing.height * side.height);
	const zoom = Math.max(side.width, side.height) / square;
	return keepOnPhoto({ turns: framing.turns, zoom, x: framing.x + framing.width / 2, y: framing.y + framing.height / 2 }, photo);
}

/** A quarter turn to the right (1) or left (-1). The same part of the photo stays in the middle. */
export const turn = (view: View, direction: 1 | -1): View => ({
	...view,
	turns: (view.turns + direction + 4) % 4,
	x: direction === 1 ? 1 - view.y : view.y,
	y: direction === 1 ? view.x : 1 - view.x
});

/** One form field: turns, x, y, width, height. */
export const writeFraming = ({ turns, x, y, width, height }: Framing): string =>
	[turns, ...[x, y, width, height].map((part) => part.toFixed(5))].join(',');

/** Undefined if the text is not a framing. */
export function readFraming(text: string): Framing | undefined {
	if (!/^[0-3](,[01]\.\d{5}){4}$/.test(text)) return undefined;
	const [turns = 0, x = 0, y = 0, width = 0, height = 0] = text.split(',').map(Number);
	const fits = (start: number, length: number) => length >= 0.01 && start + length <= 1.0001;
	return fits(x, width) && fits(y, height) ? { turns, x, y, width, height } : undefined;
}
