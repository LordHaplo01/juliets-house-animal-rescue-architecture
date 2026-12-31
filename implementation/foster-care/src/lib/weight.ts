/**
 * Weights are stored in grams and shown in the organization's unit. Everyone sees the
 * same wording, whichever unit was typed.
 */
export const weightUnits = ['pounds', 'grams'] as const;
export type WeightUnit = (typeof weightUnits)[number];

export const gramsInOunce = 28.349523125;
const ouncesInPound = 16;

/** Tenths of an ounce, the smallest step that is shown. */
const tenths = (grams: number) => Math.round((grams / gramsInOunce) * 10);
const ounces = (count: number) => `${count / 10} oz`;
const wholeGrams = (grams: number) => `${Math.round(grams).toLocaleString('en-US')} g`;

/** "2 lb 3.5 oz", "14.5 oz" under a pound, or "992 g". */
export function describeWeight(grams: number, unit: WeightUnit): string {
	if (unit === 'grams') return wholeGrams(grams);
	const all = tenths(grams);
	const pounds = Math.floor(all / (ouncesInPound * 10));
	const rest = all % (ouncesInPound * 10);
	if (pounds === 0) return ounces(rest);
	return rest === 0 ? `${pounds} lb` : `${pounds} lb ${ounces(rest)}`;
}

/** "+1.5 oz" or "−1.5 oz". Changes are always in ounces, never in pounds. */
export function describeWeightChange(from: number, to: number, unit: WeightUnit): string {
	const change = unit === 'grams' ? Math.round(to) - Math.round(from) : tenths(to) - tenths(from);
	if (change === 0) return 'no change';
	const size = Math.abs(change);
	return `${change > 0 ? '+' : '−'}${unit === 'grams' ? wholeGrams(size) : ounces(size)}`;
}
