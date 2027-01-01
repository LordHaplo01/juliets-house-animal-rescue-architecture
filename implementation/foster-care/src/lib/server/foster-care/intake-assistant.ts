import { z } from 'zod';
import {
	animalLimits,
	descriptionLimit,
	type Draft,
	type DraftField,
	draftFields,
	type KnownAnimal,
	mostAnimals,
	reportLimits
} from '../../intake.ts';
import { sexes, type Species } from '../platform/animals.ts';
import type { AssistantConfiguration } from '../platform/configuration.ts';
import { dateIn, parseDate } from '../platform/dates.ts';
import { log } from '../platform/log.ts';
import type { Person } from '../platform/people.ts';
import type { RateLimit } from '../platform/rate-limit.ts';
import type { Settings } from '../platform/settings.ts';
import { requirePermission } from './permissions.ts';
import { InputError, NotFoundError } from './problems.ts';

/**
 * Turns a description into a draft of the intake form, through one workflow. It can't
 * save anything. Descriptions and drafts are never logged.
 */
export const secretHeader = 'X-Intake-Assistant-Secret';
const waitLimit = 60_000;
const answerLimit = 64 * 1024;

export type NoDraft = 'limited' | 'failed';
/** There is no draft. The person can always fill in the form. */
export class NoDraftError extends Error {
	override name = 'NoDraftError';
	readonly reason: NoDraft;

	constructor(reason: NoDraft) {
		super(reason);
		this.reason = reason;
	}
}

// ---------------------------------------------------------------------------
// What is sent

const upTo = (most: number) => z.string().refine((value) => [...value].length <= most);
const known = z.strictObject({
	number: z.int().min(1).max(999),
	word: z.string().max(20),
	removed: z.boolean(),
	...(Object.fromEntries(draftFields.map((name) => [name, upTo(animalLimits[name])])) as Record<DraftField, z.ZodString>)
});
const requestSchema = z.strictObject({
	description: z.string(),
	// Removed animals are included, so a person can have removed several.
	animals: z.array(known).max(mostAnimals * 5)
});

const speciesWords: Record<Species, string> = { cat: 'cat', dog: 'dog', rabbit: 'rabbit', guinea_pig: 'guinea pig', bird: 'bird', other: '' };

// ---------------------------------------------------------------------------
// What comes back

/** Blank if it was not stated. Anything too long makes the whole answer unusable. */
const stated = (most: number) =>
	z.string().trim().refine((value) => [...value].length <= most).nullish().transform((value) => value ?? '');
const answerSchema = z.strictObject({
	report: z.strictObject({
		where: stated(reportLimits.where),
		when: stated(reportLimits.when),
		date: stated(reportLimits.foundOn).refine((value) => value === '' || parseDate(value) !== undefined),
		notes: stated(reportLimits.notes)
	}),
	animals: z
		.array(
			z.strictObject({
				number: z.int().nullish().transform((value) => value ?? null),
				species: stated(animalLimits.species),
				age: stated(animalLimits.age),
				sex: stated(animalLimits.sex).transform((value) => value.toLowerCase()).refine((value) => value === '' || sexes.some((sex) => sex === value)),
				breed: stated(animalLimits.breed),
				markings: stated(animalLimits.markings),
				condition: stated(animalLimits.condition),
				behavior: stated(animalLimits.behavior),
				notes: stated(animalLimits.notes)
			})
		)
		.max(mostAnimals)
});

const wordsFor: [Species, RegExp][] = [
	['guinea_pig', /\bguinea pigs?\b/],
	['cat', /\b(cats?|kitt(en|y|ie)s?|tomcats?|felines?)\b/],
	['dog', /\b(dogs?|pupp(y|ies)|pups?|canines?)\b/],
	['rabbit', /\b(rabbits?|bunn(y|ies)|hares?)\b/],
	['bird', /\b(birds?|parrots?|parakeets?|cockatiels?|chickens?|hens?|roosters?|ducks?|ducklings?|pigeons?|doves?|geese|goose)\b/]
];

/** The person's word, such as "kitten", becomes a choice on the form. The word is kept for the label. */
function matchSpecies(words: string): { species: string; word: string } {
	if (!words) return { species: '', word: '' };
	const lower = words.toLowerCase();
	const species = wordsFor.find(([, pattern]) => pattern.test(lower))?.[0] ?? 'other';
	const word = species === 'cat' && /\bkitt(en|y|ie)s?\b/.test(lower) ? 'kitten' : species === 'dog' && /\bpup/.test(lower) ? 'puppy' : '';
	return { species, word };
}

/** Checks the whole answer. Undefined if any part of it can't be used. */
export function readAnswer(text: string, numbers: number[], today: string): Draft | undefined {
	let answer: unknown;
	try {
		answer = JSON.parse(text);
	} catch {
		return undefined;
	}
	const { data } = answerSchema.safeParse(answer);
	if (!data || data.report.date > today) return undefined;
	const used = data.animals.flatMap((animal) => animal.number ?? []);
	if (new Set(used).size < used.length || used.some((number) => !numbers.includes(number))) return undefined;
	const { date, ...report } = data.report;
	return { report: { ...report, foundOn: date }, animals: data.animals.map((animal) => ({ ...animal, ...matchSpecies(animal.species) })) };
}

async function readLimited(response: Response): Promise<string | undefined> {
	const parts: Uint8Array[] = [];
	let size = 0;
	for await (const part of response.body ?? []) {
		size += part.length;
		if (size > answerLimit) return undefined;
		parts.push(part);
	}
	return Buffer.concat(parts).toString('utf8');
}

// ---------------------------------------------------------------------------

/** People who are waiting for an answer */
const waiting = new Set<string>();

export interface AssistantResources {
	intakeAssistant: AssistantConfiguration | null;
	intakeAssistantLimit: RateLimit;
	settings: Settings;
}

export async function draftIntake(
	{ intakeAssistant, intakeAssistantLimit, settings }: AssistantResources,
	person: Person | null,
	wanted: unknown,
	{ waitMs = waitLimit } = {}
): Promise<Draft> {
	requirePermission(person, 'add intake');
	if (!intakeAssistant) throw new NotFoundError();
	const { data } = requestSchema.safeParse(wanted);
	const description = data?.description.trim() ?? '';
	if (!data || description === '') throw new InputError({ message: 'Describe what you found first.' });
	if ([...description].length > descriptionLimit) {
		throw new InputError({ message: `Keep the description to ${descriptionLimit.toLocaleString('en-US')} characters or fewer.` });
	}
	if (waiting.has(person.id) || !intakeAssistantLimit.allows(person.id)) throw new NoDraftError('limited');

	waiting.add(person.id);
	const started = Date.now();
	let outcome = 'unreachable';
	try {
		const response = await fetch(intakeAssistant.address, {
			method: 'POST',
			headers: { 'content-type': 'application/json', accept: 'application/json', [secretHeader]: intakeAssistant.secret },
			body: JSON.stringify({ description, animals: data.animals.map(describeAnimal) }),
			// The secret is never sent on to another address.
			redirect: 'error',
			signal: AbortSignal.timeout(waitMs)
		});
		if (!response.ok) {
			outcome = `status ${response.status}`;
			await response.body?.cancel();
			throw new NoDraftError('failed');
		}
		const text = await readLimited(response);
		const draft = text === undefined ? undefined : readAnswer(text, data.animals.map((animal) => animal.number), dateIn(settings.organization.timeZone));
		outcome = draft ? 'drafted' : 'unusable';
		if (!draft) throw new NoDraftError('failed');
		return draft;
	} catch (problem) {
		if (problem instanceof NoDraftError) throw problem;
		if (problem instanceof Error && problem.name === 'TimeoutError') outcome = 'too slow';
		throw new NoDraftError('failed');
	} finally {
		waiting.delete(person.id);
		log(outcome === 'drafted' ? 'info' : 'warn', 'intake_assistant', { outcome, milliseconds: Date.now() - started });
	}
}

/** The workflow sees the same words that come back from it. */
const describeAnimal = ({ word, species, ...animal }: KnownAnimal) => ({ ...animal, species: word || (speciesWords[species as Species] ?? '') });
