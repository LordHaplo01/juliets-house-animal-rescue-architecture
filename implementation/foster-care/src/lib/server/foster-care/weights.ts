import type { Pool } from 'pg';
import { describeWeight, describeWeightChange, gramsInOunce, type WeightUnit } from '../../weight.ts';
import { dateIn, daysBetween, describeDateBriefly, describeTime } from '../platform/dates.ts';
import type { Person } from '../platform/people.ts';
import { findFostered, type Resources } from './animals.ts';
import { metricsFor } from './metrics.ts';
import { requirePermission } from './permissions.ts';
import { visibleUpdate } from './updates.ts';

interface Weight {
	grams: number;
	at: Date;
	/** In the organization's time zone */
	day: string;
}

/** Each animal's weights, oldest first. Removed and moved updates don't count. */
export async function weightsOf(database: Pool, animalIds: string[], timeZone: string): Promise<Map<string, Weight[]>> {
	const { rows } = await database.query(
		`SELECT m.animal_id AS "animalId", m.value, u.occurred_at AS at FROM foster_care.metric_entry m
		 JOIN foster_care.care_update u ON u.id = m.update_id
		 WHERE m.animal_id = ANY($1::uuid[]) AND m.metric = 'weight' AND ${visibleUpdate}
		 ORDER BY u.occurred_at, u.recorded_at, u.id DESC`,
		[animalIds]
	);
	const weights = new Map<string, Weight[]>();
	for (const row of rows) {
		const list = weights.get(row.animalId) ?? [];
		if (list.length === 0) weights.set(row.animalId, list);
		list.push({ grams: Number(row.value), at: row.at, day: dateIn(timeZone, row.at) });
	}
	return weights;
}

/** "+1.5 oz over 3 days": the latest weight compared with the last one from an earlier day. */
export function latestChange(weights: Weight[], unit: WeightUnit): string | null {
	const latest = weights.at(-1);
	const before = latest && weights.findLast((weight) => weight.day < latest.day);
	if (!before) return null;
	const days = daysBetween(before.day, latest.day);
	return `${describeWeightChange(before.grams, latest.grams, unit)} over ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** Everything in percent of the chart's width and height, from the top left. */
export interface WeightChart {
	/** What a screen reader says instead of the picture */
	summary: string;
	points: { x: number; y: number; weight: string; when: string }[];
	lines: { x1: number; y1: number; x2: number; y2: number }[];
	weights: { y: number; label: string }[];
	dates: { x: number; label: string }[];
}

export interface WeightHistory {
	change: string | null;
	/** "Last 30 days", "Last 90 days", or "All weights" */
	range: string;
	/** Null with fewer than three weights. The numbers are shown instead. */
	chart: WeightChart | null;
	/** The same weights as the chart, newest first */
	table: { when: string; weight: string }[];
	/** There are weights outside the range. */
	more: boolean;
	all: boolean;
}

export async function getWeightHistory(
	{ database, settings }: Pick<Resources, 'database' | 'settings'>,
	person: Person | null,
	animalId: string,
	{ all = false, now = new Date() } = {}
): Promise<WeightHistory> {
	requirePermission(person, 'view records');
	await findFostered(database, animalId);
	const { timeZone, units } = settings.organization;
	const weights = (await weightsOf(database, [animalId], timeZone)).get(animalId) ?? [];
	const today = dateIn(timeZone, now);
	const within = (days: number) => weights.filter((weight) => daysBetween(weight.day, today) < days);

	const month = within(30);
	const days = month.length >= 6 ? 30 : 90;
	const shown = all ? weights : days === 30 ? month : within(90);
	const when = (weight: Weight) => `${describeDateBriefly(weight.day, today)}, ${describeTime(weight.at, timeZone)}`;
	const breakAfter = metricsFor(settings).find((metric) => metric.id === 'weight')?.breakAfterDays ?? 14;
	return {
		change: latestChange(weights, units.weight),
		range: all ? 'All weights' : `Last ${days} days`,
		chart: shown.length < 3 ? null : draw(shown, units.weight, breakAfter, today, timeZone, when),
		table: shown.map((weight) => ({ when: when(weight), weight: describeWeight(weight.grams, units.weight) })).reverse(),
		more: shown.length < weights.length,
		all
	};
}

/** Keeps the first and last dot inside the chart. */
const edge = 2;

function draw(shown: Weight[], unit: WeightUnit, breakAfter: number, today: string, timeZone: string, when: (weight: Weight) => string): WeightChart {
	const [first, last] = [shown[0]!, shown.at(-1)!];
	const length = last.at.getTime() - first.at.getTime();
	const across = (time: number) => (length === 0 ? 50 : edge + ((time - first.at.getTime()) / length) * (100 - 2 * edge));

	const sizes = shown.map((weight) => weight.grams);
	const [low, high] = [Math.min(...sizes), Math.max(...sizes)];
	const marks = weightMarks(low, high, unit);
	const [bottom, top] = [marks[0]!, marks.at(-1)!];
	const up = (grams: number) => 100 - edge * 2 - ((grams - bottom) / (top - bottom)) * (100 - 4 * edge);

	const points = shown.map((weight) => ({
		x: across(weight.at.getTime()),
		y: up(weight.grams),
		weight: describeWeight(weight.grams, unit),
		when: when(weight)
	}));
	const lines = points.slice(1).flatMap((point, index) => {
		const before = points[index]!;
		// A long time without a weight is left open, never filled in.
		if (shown[index + 1]!.at.getTime() - shown[index]!.at.getTime() > breakAfter * 86_400_000) return [];
		return [{ x1: before.x, y1: before.y, x2: point.x, y2: point.y }];
	});
	const day = (weight: Weight) => describeDateBriefly(weight.day, today);
	return {
		summary:
			`${shown.length} weights from ${day(first)} to ${day(last)}. First ${describeWeight(first.grams, unit)}, last ${describeWeight(last.grams, unit)}, ` +
			`lowest ${describeWeight(low, unit)}, highest ${describeWeight(high, unit)}.`,
		points,
		lines,
		weights: marks.map((grams) => ({ y: up(grams), label: describeWeight(grams, unit) })),
		dates: dateMarks(first, last, today, timeZone).map(({ part, label }) => ({ x: edge + part * (100 - 2 * edge), label }))
	};
}

/** Three to five round numbers, in grams, that reach past the lowest and highest weight. */
export function weightMarks(low: number, high: number, unit: WeightUnit): number[] {
	const size = unit === 'grams' ? 1 : gramsInOunce;
	// Halves and doubles of an ounce, and then whole pounds, look round in pounds and ounces.
	const steps = unit === 'grams' ? [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10_000] : [0.5, 1, 2, 4, 8, 16, 32, 80, 160, 320];
	const [least, most] = [low / size, high / size];
	for (const step of steps) {
		// Saved weights are rounded, so 24 oz can come back a hair over 24.
		const from = Math.floor(least / step + 0.001);
		const to = Math.max(Math.ceil(most / step - 0.001), from + 2);
		if (to - from <= 4) return Array.from({ length: to - from + 1 }, (_, index) => (from + index) * step * size);
	}
	// Far more than any animal here. The two ends are enough.
	return [low, (low + high) / 2, high];
}

/** The first and last date, and the middle one if there is room between them. */
function dateMarks(first: Weight, last: Weight, today: string, timeZone: string): { part: number; label: string }[] {
	const days = daysBetween(first.day, last.day);
	if (days === 0) return [{ part: 0.5, label: describeDateBriefly(first.day, today) }];
	const marks = [{ part: 0, label: describeDateBriefly(first.day, today) }];
	if (days >= 4) {
		const middle = new Date((first.at.getTime() + last.at.getTime()) / 2);
		// The middle of the chart, named by the day it falls on
		marks.push({ part: 0.5, label: describeDateBriefly(dateIn(timeZone, middle), today) });
	}
	return [...marks, { part: 1, label: describeDateBriefly(last.day, today) }];
}
