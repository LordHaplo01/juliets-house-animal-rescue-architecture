import { expect, test } from 'vitest';
import { describeWeight, describeWeightChange, gramsInOunce } from '../../src/lib/weight.ts';

const ounces = (count: number) => count * gramsInOunce;

test.each([
	[14.5, '14.5 oz'],
	[3, '3 oz'],
	[16, '1 lb'],
	[35, '2 lb 3 oz'],
	[35.5, '2 lb 3.5 oz'],
	[15.94, '15.9 oz'],
	// Rounds up to a whole pound instead of showing "16 oz".
	[15.96, '1 lb'],
	[31.96, '2 lb']
])('%s ounces is shown as %s', (count, expected) => {
	expect(describeWeight(ounces(count), 'pounds')).toBe(expected);
});

test('grams are shown in the organization’s unit', () => {
	expect(describeWeight(992, 'pounds')).toBe('2 lb 3 oz');
	expect(describeWeight(992, 'grams')).toBe('992 g');
	expect(describeWeight(1250.4, 'grams')).toBe('1,250 g');
});

test('changes are in ounces, even above a pound', () => {
	expect(describeWeightChange(ounces(30), ounces(31.5), 'pounds')).toBe('+1.5 oz');
	expect(describeWeightChange(ounces(31.5), ounces(30), 'pounds')).toBe('−1.5 oz');
	expect(describeWeightChange(ounces(10), ounces(50), 'pounds')).toBe('+40 oz');
	expect(describeWeightChange(ounces(10), ounces(10.01), 'pounds')).toBe('no change');
	expect(describeWeightChange(900, 945, 'grams')).toBe('+45 g');
});
