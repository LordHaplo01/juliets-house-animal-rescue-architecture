/**
 * Calendar dates and ages, always in the organization's time zone. Dates are written
 * as "2026-12-31". Text is made here, so the server and browser never disagree.
 */
export const ageUnits = ['days', 'weeks', 'months', 'years'] as const;
export type AgeUnit = (typeof ageUnits)[number];
export interface Age {
	amount: number;
	unit: AgeUnit;
}

const language = 'en-US';

function zoned(moment: Date, timeZone: string) {
	return Temporal.Instant.fromEpochMilliseconds(moment.getTime()).toZonedDateTimeISO(timeZone);
}

export function dateIn(timeZone: string, moment = new Date()): string {
	return zoned(moment, timeZone).toPlainDate().toString();
}

/** A real date written as "2026-12-31", or undefined. */
export function parseDate(text: string): string | undefined {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return undefined;
	try {
		return Temporal.PlainDate.from(text, { overflow: 'reject' }).toString();
	} catch {
		return undefined;
	}
}

/** Reads "2026-12-31T14:05", as a date and time field sends it, or returns undefined. */
export function parseLocalTime(text: string, timeZone: string): Date | undefined {
	if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(text)) return undefined;
	try {
		const local = Temporal.PlainDateTime.from(text, { overflow: 'reject' });
		return new Date(local.toZonedDateTime(timeZone).epochMilliseconds);
	} catch {
		return undefined;
	}
}

/** Writes a moment as a date and time field needs it: "2026-12-31T14:05". */
export function writeLocalTime(moment: Date, timeZone: string): string {
	return zoned(moment, timeZone).toPlainDateTime().toString({ smallestUnit: 'minute' });
}

/** An estimated age becomes a date, so the animal keeps getting older. */
export function birthDateFromAge(age: Age, today: string): string {
	return Temporal.PlainDate.from(today).subtract({ [age.unit]: age.amount }).toString();
}

/** The unit people normally use: days, then weeks until three months, then months, then years. */
export function ageOn(birthDate: string, today: string): Age {
	const born = Temporal.PlainDate.from(birthDate);
	const days = born.until(today, { largestUnit: 'days' }).days;
	const months = born.until(today, { largestUnit: 'months' }).months;
	if (days < 14) return { amount: days, unit: 'days' };
	if (months < 3) return { amount: Math.floor(days / 7), unit: 'weeks' };
	if (months < 24 && months !== 12) return { amount: months, unit: 'months' };
	return { amount: Math.floor(months / 12), unit: 'years' };
}

/** "9 weeks", or "about 9 weeks (estimated)". */
export function describeAge(birthDate: string, estimated: boolean, today: string): string {
	const { amount, unit } = ageOn(birthDate, today);
	const age = `${amount} ${amount === 1 ? unit.slice(0, -1) : unit}`;
	return estimated ? `about ${age} (estimated)` : age;
}

/** "December 31, 2026" */
export function describeDate(date: string): string {
	return Temporal.PlainDate.from(date).toLocaleString(language, { dateStyle: 'long' });
}

/** "Today", "Yesterday", "Monday, December 28", or "December 28, 2025" */
export function describeDay(moment: Date, timeZone: string, now = new Date()): string {
	const date = zoned(moment, timeZone).toPlainDate();
	const today = zoned(now, timeZone).toPlainDate();
	const days = date.until(today).days;
	if (days === 0) return 'Today';
	if (days === 1) return 'Yesterday';
	if (date.year !== today.year) return describeDate(date.toString());
	return date.toLocaleString(language, { weekday: 'long', month: 'long', day: 'numeric' });
}

/** Whole calendar days from one date to a later one */
export function daysBetween(from: string, to: string): number {
	return Temporal.PlainDate.from(from).until(to, { largestUnit: 'days' }).days;
}

/** "Dec 28", or "Dec 28, 2025" in another year */
export function describeDateBriefly(date: string, today: string): string {
	const year = date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric';
	return Temporal.PlainDate.from(date).toLocaleString(language, { month: 'short', day: 'numeric', year });
}

/** "today", "yesterday", "Dec 28", or "Dec 28, 2025", for small spaces */
export function describeDayBriefly(moment: Date, timeZone: string, now = new Date()): string {
	const date = zoned(moment, timeZone).toPlainDate();
	const today = zoned(now, timeZone).toPlainDate();
	const days = date.until(today).days;
	if (days === 0) return 'today';
	if (days === 1) return 'yesterday';
	const year = date.year === today.year ? undefined : 'numeric';
	return date.toLocaleString(language, { month: 'short', day: 'numeric', year });
}

/** "2:05 PM" */
export function describeTime(moment: Date, timeZone: string): string {
	return moment.toLocaleTimeString(language, { timeZone, timeStyle: 'short' }).replace('\u202f', ' ');
}
