import { expect, test } from 'vitest';
import { metricIds, metricsFor } from '../../src/lib/server/foster-care/metrics.ts';
import { parseSettings } from '../../src/lib/server/platform/settings.ts';

const base = 'organization: { name: Test Rescue, timeZone: Etc/UTC }\nsessions: { idleDays: 14, maximumDays: 90 }\n';
const contact = 'contacts: { helper: { name: Test contact, phone: "000 000" } }\n';
const metrics = (more = '') => metricsFor(parseSettings(base + more));
const find = (id: string, more = '') => metrics(more).find((metric) => metric.id === id);

test('a settings file from before updates still works, and nothing is urgent', () => {
	expect(metrics().map((metric) => metric.id)).toEqual(metricIds);
	expect(metrics().filter((metric) => metric.first).map((metric) => metric.id)).toEqual([
		'weight', 'eating', 'stool', 'urine', 'eyes_nose', 'energy', 'temperature'
	]);
	expect(metrics().flatMap((metric) => metric.choices).filter((choice) => choice.contact)).toEqual([]);
});

test('has the agreed choices', () => {
	const labels = (id: string) => find(id)?.choices.map((choice) => choice.label);
	expect(labels('stool')).toEqual(['Firm', 'Soft', 'Loose', 'Watery', 'Bloody', 'Black or tarry', 'None seen']);
	expect(labels('urine')).toContain('Blood seen');
	expect(labels('energy')).toEqual(['Playful', 'Normal', 'Quiet', 'Weak or hard to wake']);
	const several = metrics().filter((metric) => metric.kind === 'choices' && !metric.one);
	expect(several.map((metric) => metric.id)).toEqual(['stool', 'urine', 'eyes_nose', 'skin_coat', 'ears', 'mouth_gums', 'belly']);
	// Each has exactly one choice that can't be combined.
	expect(several.map((metric) => metric.choices.filter((choice) => choice.alone).map((choice) => choice.id))).toEqual([
		['none_seen'], ['none_seen'], ['clear'], ['healthy'], ['clean'], ['pink'], ['soft']
	]);
});

test('only clearly ordinary choices are marked, and never an urgent or added one', () => {
	const ordinary = (more = '') =>
		metrics(more).flatMap((metric) => metric.choices.filter((choice) => choice.ordinary).map((choice) => `${metric.id}: ${choice.label}`));
	const agreed = [
		'eating: Ate well', 'stool: Firm', 'urine: Usual amount', 'eyes_nose: Clear', 'energy: Playful', 'energy: Normal',
		'skin_coat: Looks healthy', 'ears: Clean', 'mouth_gums: Pink', 'belly: Soft', 'vomiting: None'
	];
	expect(ordinary()).toEqual(agreed);
	const more = `${contact}health: { metrics: { stool: { choices: { firm: { urgent: helper }, new_kind: { label: New kind } } } } }\n`;
	expect(ordinary(more)).toEqual(agreed.filter((choice) => choice !== 'stool: Firm'));
});

test('settings can change labels, order, choices, and limits, and mark a choice urgent', () => {
	const more = `${contact}health:
  shownFirst: [stool, weight]
  metrics:
    weight: { askAtChange: 40, highest: 9000 }
    stool:
      label: Litter box
      order: [watery]
      choices:
        black_tarry: { urgent: helper }
        firm: { label: Well formed }
        loose: { retired: true }
        new_kind: { label: New kind }
`;
	expect(metrics(more).slice(0, 3).map((metric) => [metric.id, metric.first])).toEqual([['stool', true], ['weight', true], ['eating', false]]);
	expect(find('weight', more)).toMatchObject({ askAtChange: 40, highest: 9000, lowest: 30, breakAfterDays: 14 });
	const stool = find('stool', more);
	expect(stool?.label).toBe('Litter box');
	expect(stool?.choices.map((choice) => choice.id)).toEqual(['watery', 'firm', 'soft', 'loose', 'bloody', 'black_tarry', 'none_seen', 'new_kind']);
	expect(stool?.choices.filter((choice) => choice.contact)).toMatchObject([{ id: 'black_tarry', contact: { name: 'Test contact', phone: '000 000' } }]);
	expect(stool?.choices.find((choice) => choice.id === 'loose')?.retired).toBe(true);
});

test.each([
	['an urgent choice with nobody to call', 'health: { metrics: { stool: { choices: { bloody: { urgent: private-name } } } } }', 'must name someone listed under contacts'],
	['an unknown metric', 'health: { metrics: { made_up: { label: A } } }', 'not a known metric'],
	['a new choice without a label', 'health: { metrics: { stool: { choices: { new_kind: {} } } } }', 'needs a label'],
	['limits that cross', 'health: { metrics: { weight: { lowest: 90000 } } }', 'must be less than highest'],
	['a chart setting for something else', 'health: { metrics: { stool: { breakAfterDays: 5 } } }', 'only for weight'],
	['choices for a number', 'health: { metrics: { weight: { order: [private-name] } } }', "doesn't have choices"],
	['an unknown choice in the order', 'health: { metrics: { stool: { order: [private-name] } } }', 'not a choice'],
	['a contact that can’t be dialed', 'contacts: { helper: { name: A, phone: private-number } }', 'is not a phone number'],
	['an unknown unit', 'contacts: {}\nhealth: { metrics: { weight: { unit: private-unit } } }', 'not a known setting']
])('refuses %s without printing the value', (_, more, expected) => {
	let message = '';
	try {
		metrics(more);
	} catch (error) {
		message = (error as Error).message;
	}
	expect(message).toContain(expected);
	expect(message).not.toContain('private');
});
