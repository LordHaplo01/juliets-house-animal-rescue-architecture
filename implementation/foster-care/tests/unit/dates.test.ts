import { expect, test } from 'vitest';
import {
	ageOn,
	birthDateFromAge,
	dateIn,
	describeAge,
	describeDay,
	describeDayBriefly,
	parseDate,
	parseLocalTime
} from '../../src/lib/server/platform/dates.ts';
import { localNow, readDateTaken, suggestTaken } from '../../src/lib/photo-choice.ts';
import { asFile, phonePhoto } from '../support/photos.ts';

const zone = 'America/New_York';

test('the date is the organization’s, not the server’s', () => {
	const late = new Date('2026-07-02T03:30:00Z');
	expect(dateIn(zone, late)).toBe('2026-07-01');
	expect(dateIn('Etc/UTC', late)).toBe('2026-07-02');
	expect(localNow(zone, late)).toBe('2026-07-01T23:30');
	expect(localNow(zone, new Date('2026-07-01T04:05:00Z'))).toBe('2026-07-01T00:05');
});

test.each([
	['2026-06-30', '0 days'],
	['2026-06-29', '1 day'],
	['2026-06-17', '13 days'],
	['2026-06-16', '2 weeks'],
	['2026-04-28', '9 weeks'],
	['2026-03-31', '13 weeks'],
	['2026-03-30', '3 months'],
	['2025-07-01', '11 months'],
	['2025-06-30', '1 year'],
	['2025-05-30', '13 months'],
	['2024-07-01', '23 months'],
	['2024-06-30', '2 years'],
	['2016-01-01', '10 years']
])('an animal born on %s is %s old', (born, expected) => {
	expect(describeAge(born, false, '2026-06-30')).toBe(expected);
	expect(describeAge(born, true, '2026-06-30')).toBe(`about ${expected} (estimated)`);
});

test('an estimated age reads the same on the day it is entered, and grows afterward', () => {
	for (const today of ['2026-06-30', '2026-03-31', '2028-02-29', '2026-12-31']) {
		for (const age of [{ amount: 3, unit: 'days' }, { amount: 9, unit: 'weeks' }, { amount: 5, unit: 'months' }, { amount: 4, unit: 'years' }] as const) {
			expect(ageOn(birthDateFromAge(age, today), today)).toEqual(age);
		}
	}
	expect(describeAge(birthDateFromAge({ amount: 9, unit: 'weeks' }, '2026-06-01'), true, '2026-06-15')).toBe('about 11 weeks (estimated)');
});

test('accepts only real dates and times', () => {
	expect(parseDate('2028-02-29')).toBe('2028-02-29');
	for (const text of ['2026-02-29', '2026-13-01', '26-1-1', 'yesterday', '']) expect(parseDate(text)).toBeUndefined();
	expect(parseLocalTime('2026-07-01T23:30', zone)?.toISOString()).toBe('2026-07-02T03:30:00.000Z');
	// This time was skipped and this one happened twice when the clocks changed. Both still work.
	expect(parseLocalTime('2026-03-08T02:30', zone)?.toISOString()).toBe('2026-03-08T07:30:00.000Z');
	expect(parseLocalTime('2026-11-01T01:30', zone)?.toISOString()).toBe('2026-11-01T05:30:00.000Z');
	for (const text of ['2026-07-01', '2026-07-01T25:00', '2026-07-01T10:00Z', 'now']) expect(parseLocalTime(text, zone)).toBeUndefined();
});

test('describes days in plain words', () => {
	const now = new Date('2026-07-02T03:30:00Z');
	const on = (text: string) => describeDay(new Date(text), zone, now);
	expect(on('2026-07-01T04:00:00Z')).toBe('Today');
	expect(on('2026-07-01T03:59:00Z')).toBe('Yesterday');
	expect(on('2026-06-28T12:00:00Z')).toBe('Sunday, June 28');
	expect(on('2025-06-28T12:00:00Z')).toBe('June 28, 2025');
	expect(describeDayBriefly(new Date('2026-06-28T12:00:00Z'), zone, now)).toBe('Jun 28');
	expect(describeDayBriefly(new Date('2025-06-28T12:00:00Z'), zone, now)).toBe('Jun 28, 2025');
});

test('suggests the date a photo was taken, and now if there is no believable one', async () => {
	const photo = await phonePhoto('jpeg');
	expect(await suggestTaken(asFile(photo), zone)).toBe('2026-03-04T05:06');
	const now = localNow(zone).slice(0, 13);
	expect((await suggestTaken(asFile(await phonePhoto('jpeg', { taken: '2090:01:01 00:00:00' })), zone)).slice(0, 13)).toBe(now);
	expect((await suggestTaken(asFile(await phonePhoto('png')), zone)).slice(0, 13)).toBe(now);
	// Damaged photos never cause an error, wherever they end.
	for (let length = 0; length < 700; length += 3) {
		const cut = new Uint8Array(photo.subarray(0, length)).buffer;
		expect(() => readDateTaken(cut)).not.toThrow();
	}
});
