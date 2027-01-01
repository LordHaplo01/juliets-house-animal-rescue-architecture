import { expect, test } from 'vitest';
import { closest, type Framing, framingOf, keepOnPhoto, readFraming, turn, turnedSize, viewOf, visibleBox, wholePhoto, writeFraming } from '../../src/lib/framing.ts';

const photos = [{ width: 1200, height: 1600 }, { width: 1600, height: 1200 }, { width: 3000, height: 500 }, { width: 900, height: 900 }];
const views = [0, 1, 2, 3].flatMap((turns) =>
	[1, 1.3, 2.4, closest].flatMap((zoom) => [[0, 0], [0.5, 0.5], [0.8, 0.1], [1, 1]].map(([x = 0, y = 0]) => ({ turns, zoom, x, y })))
);

test('the photo fills every shape, with the chosen area in the middle', () => {
	for (const photo of photos) {
		for (const view of views) {
			const framing = framingOf(view, photo);
			const side = turnedSize(photo, view.turns);
			const area = { x: framing.x * side.width, y: framing.y * side.height, width: framing.width * side.width, height: framing.height * side.height };
			for (const shape of [0.4, 0.8, 0.9, 1, 1.6, 2, 3]) {
				const box = visibleBox(framing, photo, shape);
				expect(box.width / box.height).toBeCloseTo(shape);
				// There is never an empty place beside the photo.
				expect(box.x).toBeGreaterThanOrEqual(-0.01);
				expect(box.y).toBeGreaterThanOrEqual(-0.01);
				expect(box.x + box.width).toBeLessThanOrEqual(side.width + 0.01);
				expect(box.y + box.height).toBeLessThanOrEqual(side.height + 0.01);
				// The area is trimmed only where the photo has no more to show.
				const needed = Math.max(area.width, area.height * shape);
				if (needed <= side.width && needed / shape <= side.height) {
					expect(box.x).toBeLessThanOrEqual(area.x + 0.01);
					expect(box.y).toBeLessThanOrEqual(area.y + 0.01);
					expect(box.x + box.width).toBeGreaterThanOrEqual(area.x + area.width - 0.01);
					expect(box.y + box.height).toBeGreaterThanOrEqual(area.y + area.height - 0.01);
				}
			}
			// While adjusting, all of the chosen area is shown.
			const square = visibleBox(framing, photo, 1, true);
			expect(square.width).toBeGreaterThanOrEqual(Math.max(area.width, area.height) - 0.01);
		}
	}
	// Until someone chooses, it is the middle.
	expect(visibleBox(wholePhoto, { width: 1200, height: 1600 }, 1)).toEqual({ x: 0, y: 200, width: 1200, height: 1200 });
});

test('an adjustment opens again exactly as it was saved', () => {
	for (const photo of photos) {
		for (const start of views) {
			const view = keepOnPhoto(start, photo);
			const saved = readFraming(writeFraming(framingOf(view, photo))) as Framing;
			const again = viewOf(saved, photo);
			expect(again.turns).toBe(view.turns);
			for (const key of ['zoom', 'x', 'y'] as const) expect(again[key]).toBeCloseTo(view[key], 2);
		}
		expect(framingOf(viewOf(wholePhoto, photo), photo)).toEqual(wholePhoto);
	}
});

test('turning keeps the same part of the photo in the middle', () => {
	const view = { turns: 0, zoom: 3, x: 0.2, y: 0.7 };
	expect(turn(view, 1)).toMatchObject({ turns: 1, x: expect.closeTo(0.3), y: 0.2 });
	expect(turn(view, -1)).toMatchObject({ turns: 3, x: 0.7, y: expect.closeTo(0.8) });
	const around = [1, 1, 1, 1].reduce((current) => turn(current, 1), view);
	expect(around).toMatchObject({ turns: 0, x: expect.closeTo(0.2), y: expect.closeTo(0.7) });
});

test('refuses anything that is not a framing', () => {
	expect(readFraming(writeFraming(wholePhoto))).toEqual(wholePhoto);
	for (const text of ['', '4,0.00000,0.00000,1.00000,1.00000', '0,0.50000,0.00000,1.00000,1.00000', '0,0.00000,0.00000,0.00000,1.00000', '0,NaN,0,1,1', '0,-0.10000,0.00000,1.00000,1.00000', "0,0.00000,0.00000,1.00000,1.00000'--"]) {
		expect(readFraming(text), text).toBeUndefined();
	}
});
