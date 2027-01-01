import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { getHome } from '../../src/lib/server/foster-care/home.ts';
import { NotAllowedError } from '../../src/lib/server/foster-care/permissions.ts';
import { addUpdate, removeOrRestoreUpdate } from '../../src/lib/server/foster-care/updates.ts';
import { getWeightHistory, weightMarks } from '../../src/lib/server/foster-care/weights.ts';
import type { Person } from '../../src/lib/server/platform/people.ts';
import { parseSettings } from '../../src/lib/server/platform/settings.ts';
import { gramsInOunce } from '../../src/lib/weight.ts';
import { useFosterCare } from '../support/foster-care.ts';

const care = useFosterCare();
const { resources } = care;
/** Noon in the organization's time zone */
const day = (date: string, time = '17:00') => new Date(`${date}T${time}:00Z`);
const now = day('2026-06-30');

/** Saves weights in ounces. Large differences are confirmed, because they are not what is tested here. */
async function weigh(person: Person, animal: string, weights: [string, number][]) {
	const ids: string[] = [];
	for (const [date, ounces] of weights) {
		const at = date.includes('T') ? new Date(`${date}:00Z`) : day(date);
		const fields = { weightUnit: ['pounds'], pounds: [''], ounces: [String(ounces)], requestKey: [randomUUID()] };
		ids.push(
			await addUpdate(resources, person, animal, fields, { now: at }).catch((problem) =>
				addUpdate(resources, person, animal, { ...fields, confirmed: [problem.confirmation] }, { now: at })
			)
		);
	}
	return ids;
}
const june = (count: number, first = 1) => Array.from({ length: count }, (_, index): [string, number] => [`2026-06-${String(first + index).padStart(2, '0')}`, 20 + index / 2]);
const read = (person: Person, animal: string, more = {}) => getWeightHistory(resources, person, animal, { now, ...more });

test('without weights there is nothing to show, and with fewer than three there is no chart', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	expect(await read(foster, animal)).toMatchObject({ change: null, chart: null, table: [], more: false });
	await weigh(foster, animal, [['2026-06-27', 32], ['2026-06-30', 33.5]]);
	expect(await read(foster, animal)).toMatchObject({ change: '+1.5 oz over 3 days', chart: null, table: [{ weight: '2 lb 1.5 oz' }, { weight: '2 lb' }] });
	await weigh(foster, animal, [['2026-06-30T18:00', 34]]);
	expect((await read(foster, animal)).chart?.points).toHaveLength(3);
});

test('the change is from an earlier day, never from the same one', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	await weigh(foster, animal, [['2026-06-30T12:00', 32], ['2026-06-30T17:00', 33]]);
	expect((await read(foster, animal)).change).toBeNull();
	// Late in the evening in New York is already the next day in UTC.
	await weigh(foster, animal, [['2026-06-30T02:00', 31]]);
	expect((await read(foster, animal)).change).toBe('+2 oz over 1 day');
	const home = (await getHome(resources, foster, now)).animals[0];
	expect(home?.weight).toEqual({ text: '2 lb 1 oz', when: 'today', change: '+2 oz over 1 day' });
});

test('shows 30 days, or 90 if fewer than 6 weights are in those 30', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	await weigh(foster, animal, [['2026-01-10', 15], ['2026-05-01', 18], ['2026-05-20', 19], ...june(5, 10)]);
	const few = await read(foster, animal);
	expect([few.range, few.table.length, few.more]).toEqual(['Last 90 days', 7, true]);
	await weigh(foster, animal, [['2026-06-15', 23]]);
	const enough = await read(foster, animal);
	expect([enough.range, enough.table.length, enough.more]).toEqual(['Last 30 days', 6, true]);
	const all = await read(foster, animal, { all: true });
	expect([all.range, all.table.length, all.more]).toEqual(['All weights', 9, false]);
});

test('the line breaks after more than 14 days without a weight, or what settings say', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	await weigh(foster, animal, [['2026-05-01', 18], ['2026-05-15', 19], ['2026-05-30', 20], ['2026-06-01', 21]]);
	const { chart } = await read(foster, animal);
	expect(chart?.points).toHaveLength(4);
	// 14 days stay joined, and 15 do not.
	expect(chart?.lines.map((line) => [line.x1, line.x2])).toEqual([
		[chart?.points[0]?.x, chart?.points[1]?.x],
		[chart?.points[2]?.x, chart?.points[3]?.x]
	]);
	const settings = parseSettings(
		'organization: { name: A, timeZone: America/New_York }\nsessions: { idleDays: 14, maximumDays: 90 }\nhealth: { metrics: { weight: { breakAfterDays: 1 } } }'
	);
	expect((await getWeightHistory({ ...resources, settings }, foster, animal, { now })).chart?.lines).toEqual([]);
});

test('places weights by their real dates, inside the chart', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const [, , mistake] = await weigh(foster, animal, [['2026-06-01', 20], ['2026-06-02', 21], ['2026-06-03', 90], ['2026-06-11', 24]]);
	await removeOrRestoreUpdate(resources, foster, animal, mistake!, 'remove');
	const { chart } = await read(foster, animal);
	const [first, second, last] = chart!.points;
	expect([first!.x, last!.x]).toEqual([2, 98]);
	expect((second!.x - first!.x) / (last!.x - first!.x)).toBeCloseTo(0.1);
	expect(first!.y).toBeGreaterThan(second!.y);
	for (const item of [...chart!.points, ...chart!.weights]) {
		expect(item.y).toBeGreaterThanOrEqual(0);
		expect(item.y).toBeLessThanOrEqual(100);
	}
	expect(chart!.weights.map((mark) => mark.label)).toEqual(['1 lb 4 oz', '1 lb 5 oz', '1 lb 6 oz', '1 lb 7 oz', '1 lb 8 oz']);
	expect(chart!.dates.map((date) => date.label.replace(', 2026', ''))).toEqual(['Jun 1', 'Jun 6', 'Jun 11']);
	expect(chart!.summary).toContain('3 weights from Jun 1 to Jun 11.');
});

test.each([
	['one weight', 900, 900, 'pounds'],
	['a kitten', 300, 1400, 'pounds'],
	['a small change', 992, 1000, 'pounds'],
	['a large dog', 20_000, 48_000, 'pounds'],
	['grams', 410, 470, 'grams'],
	['the lightest', 31, 33, 'grams']
] as const)('the weight axis has a few round marks around %s', (_, low, high, unit) => {
	const marks = weightMarks(low, high, unit);
	expect(marks.length).toBeGreaterThanOrEqual(3);
	expect(marks.length).toBeLessThanOrEqual(5);
	expect(marks[0]).toBeLessThanOrEqual(low + 0.001);
	expect(marks.at(-1)).toBeGreaterThanOrEqual(high - 0.001);
	const size = unit === 'grams' ? 1 : gramsInOunce / 2;
	for (const mark of marks) expect(Math.abs(mark / size - Math.round(mark / size))).toBeLessThan(1e-6);
});

test('only people who are signed in can see weights', async () => {
	const foster = await care.person('foster');
	await expect(getWeightHistory(resources, null, await care.animal(foster))).rejects.toBeInstanceOf(NotAllowedError);
});
