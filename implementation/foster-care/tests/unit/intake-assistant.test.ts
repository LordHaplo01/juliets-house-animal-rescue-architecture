import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { blankAnimal } from '../../src/lib/intake.ts';
import { draftIntake, NoDraftError, readAnswer } from '../../src/lib/server/foster-care/intake-assistant.ts';
import { NotAllowedError } from '../../src/lib/server/foster-care/permissions.ts';
import { InputError, NotFoundError } from '../../src/lib/server/foster-care/problems.ts';
import type { Person, Role } from '../../src/lib/server/platform/people.ts';
import { RateLimit } from '../../src/lib/server/platform/rate-limit.ts';
import { settings } from '../support/foster-care.ts';
import { answerWith, draftOf, TestAssistant } from '../support/intake-assistant.ts';

const assistant = new TestAssistant();
beforeAll(() => assistant.start());
afterAll(() => assistant.stop());
afterEach(() => vi.restoreAllMocks());

const person = (...roles: Role[]): Person => ({ id: randomUUID(), name: 'Private Name', roles });
const resources = (address = assistant.address) => ({
	intakeAssistant: { address: new URL(address), secret: assistant.secret }, intakeAssistantLimit: new RateLimit(20, 600_000), settings
});
const { name: _, ...blank } = blankAnimal(1);
const wanted = (description: unknown = 'A private kitten', animals: unknown[] = [{ ...blank, removed: false }]) => ({ description, animals });
/** What was written to the log while the work ran */
async function logged(work: () => Promise<unknown>) {
	const lines: string[] = [];
	for (const name of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, name).mockImplementation((...parts) => void lines.push(parts.join(' ')));
	for (const stream of [process.stdout, process.stderr]) vi.spyOn(stream, 'write').mockImplementation((part) => (lines.push(String(part)), true));
	const result = await work().catch((error) => error);
	vi.restoreAllMocks();
	return { result, log: lines.join('\n') };
}

test('returns a checked draft, and sends only the description and the animals', async () => {
	assistant.answer = answerWith(draftOf({ number: 1, species: 'Kitten', age: 'about 8 weeks', sex: 'Female', markings: ' orange ' }, { where: 'Barn', date: '2026-03-04' }));
	const animals = [{ ...blank, species: 'guinea_pig', removed: false }, { ...blank, number: 2, species: 'cat', word: 'kitten', removed: true }];
	const { result, log } = await logged(() => draftIntake(resources(), person('foster'), wanted(' A private kitten ', animals)));
	expect(result).toEqual({
		report: { where: 'Barn', when: '', notes: '', foundOn: '2026-03-04' },
		animals: [{ number: 1, species: 'cat', word: 'kitten', age: 'about 8 weeks', sex: 'female', breed: '', markings: 'orange', condition: '', behavior: '', notes: '' }]
	});
	const { headers, body } = assistant.requests.at(-1)!;
	expect(headers['x-intake-assistant-secret']).toBe(assistant.secret);
	expect(Object.keys(body).sort()).toEqual(['animals', 'description']);
	expect(body.description).toBe('A private kitten');
	expect(body.animals).toMatchObject([{ number: 1, species: 'guinea pig', removed: false }, { number: 2, species: 'kitten', removed: true }]);
	expect(JSON.stringify(body)).not.toContain('Private Name');
	expect(log).toContain('intake_assistant');
	expect(log).toContain('drafted');
	expect(log).not.toMatch(/private kitten|orange|Barn|Private Name|made-up-assistant-secret/i);
});

test.each([
	['an error', answerWith('private', 500), 'status 500'],
	['a wrong secret', answerWith('private', 403), 'status 403'],
	['something that is not JSON', answerWith('private'), 'unusable'],
	['the wrong shape', answerWith({ draft: 'private' }), 'unusable'],
	['too much', answerWith('x'.repeat(70_000)), 'unusable'],
	['another address', ((_, response) => void response.writeHead(307, { location: '/private' }).end()) as TestAssistant['answer'], 'unreachable']
])('gives no draft for %s, and logs only the outcome', async (_name, answer, outcome) => {
	assistant.answer = answer;
	const before = assistant.requests.length;
	const { result, log } = await logged(() => draftIntake(resources(), person('foster'), wanted()));
	expect(result).toMatchObject({ name: 'NoDraftError', reason: 'failed' });
	expect(log).toContain(outcome);
	expect(log).not.toContain('private');
	expect(assistant.requests).toHaveLength(before + 1);
});

test('stops waiting for a slow answer, and allows one request at a time', async () => {
	assistant.answer = () => {};
	const foster = person('foster');
	const app = resources();
	const first = logged(() => draftIntake(app, foster, wanted(), { waitMs: 400 }));
	await expect.poll(() => draftIntake(app, foster, wanted()).catch((error) => error.reason), { timeout: 300 }).toBe('limited');
	const { result, log } = await first;
	expect(result).toBeInstanceOf(NoDraftError);
	expect(log).toContain('too slow');
	assistant.answer = answerWith(draftOf());
	expect((await draftIntake(app, foster, wanted())).animals).toHaveLength(1);
	expect((await logged(() => draftIntake(resources('http://127.0.0.1:1/'), foster, wanted()))).log).toContain('unreachable');
});

test('each person has a limit', async () => {
	assistant.answer = answerWith(draftOf());
	const app = resources();
	const foster = person('foster');
	for (let count = 0; count < 20; count++) await draftIntake(app, foster, wanted());
	await expect(draftIntake(app, foster, wanted())).rejects.toMatchObject({ reason: 'limited' });
	await draftIntake(app, person('administrator'), wanted());
});

test('refuses what it must not send, before anything is sent', async () => {
	const before = assistant.requests.length;
	for (const other of [person(), person('health_director'), null]) await expect(draftIntake(resources(), other, wanted())).rejects.toBeInstanceOf(NotAllowedError);
	await expect(draftIntake({ ...resources(), intakeAssistant: null }, person('foster'), wanted())).rejects.toBeInstanceOf(NotFoundError);
	for (const body of [undefined, {}, wanted(' '), wanted('x'.repeat(4001)), wanted(7), wanted('x', [{ number: 1 }]), { ...wanted(), more: 'x' }]) {
		await expect(draftIntake(resources(), person('foster'), body)).rejects.toBeInstanceOf(InputError);
	}
	expect(assistant.requests).toHaveLength(before);
});

test('one unusable part makes the whole answer unusable', () => {
	const read = (animal: object = {}, report: object = {}, more: object = {}) => readAnswer(JSON.stringify({ ...draftOf(animal, report), ...more }), [1], '2026-06-01');
	expect(read()).toBeDefined();
	expect(read({ number: 1 })).toBeDefined();
	for (const answer of [
		read({ number: 2 }), read({ number: 1.5 }), read({ age: 8 }), read({ age: 'x'.repeat(61) }), read({ sex: 'unknown' }), read({ name: 'x' }),
		read({}, { date: '2026-06-02' }), read({}, { date: 'yesterday' }), read({}, { where: 'x'.repeat(201) }), read({}, { contact: 'x' }), read({}, {}, { extra: 1 }),
		read({}, {}, { animals: [draftOf({ number: 1 }).animals[0], draftOf({ number: 1 }).animals[0]] }), read({}, {}, { animals: Array(21).fill(draftOf().animals[0]) })
	]) {
		expect(answer).toBeUndefined();
	}
	for (const [words, species] of [['puppy', 'dog'], ['Guinea pigs', 'guinea_pig'], ['duck', 'bird'], ['bunny', 'rabbit'], ['goat', 'other'], ['catfish', 'other']]) {
		expect(read({ species: words })?.animals[0]?.species, words).toBe(species);
	}
});
