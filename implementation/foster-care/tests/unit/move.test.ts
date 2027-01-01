import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, expect, test } from 'vitest';
import { writeRecordFile } from '../../scripts/record-file.ts';
import { addPhoto } from '../../src/lib/server/foster-care/photos.ts';
import { claimFirstSignIn } from '../../src/lib/server/platform/sign-in-links.ts';
import { history } from '../support/database.ts';
import { useFosterCare } from '../support/foster-care.ts';
import { asFile, phonePhoto } from '../support/photos.ts';

const care = useFosterCare();
const folder = mkdtempSync(join(tmpdir(), 'foster-care-move-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));
const settings = 'organization: { name: "Test Rescue", timeZone: Etc/UTC }\nsessions: { idleDays: 14, maximumDays: 90 }\n';

test('packs the whole record into one file, with totals that match', async () => {
	const { resources } = care;
	const foster = await care.person('foster');
	const animal = await care.animal(foster, { name: 'Test "Kitten" é', markings: 'White chin' });
	await addPhoto(resources, foster, animal, { file: asFile(await phonePhoto('jpeg')), caption: 'First day', taken: '', requestKey: randomUUID() });
	await resources.preparation.wake();

	const file = join(folder, 'record.gz');
	const packed = await care.owner((client) => writeRecordFile(file, client, { photoDirectory: care.directory, settings, person: foster.id }));
	expect(packed.photos).toBe(4);
	expect(packed.totals['platform.animal']?.rows).toBe(1);

	const lines = gunzipSync(readFileSync(file)).toString('utf8').trimEnd().split('\n').map((line) => JSON.parse(line));
	expect(lines[0].description).toMatchObject({ format: 1, person: foster.id, settings });
	// Sign-ins and sessions belong to the computer they were made on.
	expect(lines[0].description.tables.map((table: { name: string }) => table.name)).not.toContain('platform.session');
	expect(lines.at(-1)).toEqual(packed);
	const animals = lines.filter((line) => line.table === 'platform.animal').map((line) => JSON.parse(line.row));
	expect(animals).toMatchObject([{ id: animal, name: 'Test "Kitten" é' }]);
	const photos = lines.filter((line) => line.photo);
	expect(photos).toHaveLength(4);
	for (const { photo, data } of photos) {
		const digest = (contents: Buffer) => createHash('sha256').update(contents).digest('hex');
		expect(digest(Buffer.from(data, 'base64'))).toBe(digest(readFileSync(join(care.directory, photo))));
	}
});

test('the first sign-in is linked once, and only to the person who was moved', async () => {
	const pool = care.resources.database;
	const account = (subject: string) => ({ issuer: 'https://sign-in.example/', subject });
	expect(await claimFirstSignIn(pool, account('anyone'))).toBeNull();

	const foster = await care.person('foster');
	await care.owner((client) => client.query('INSERT INTO platform.first_sign_in (person_id) VALUES ($1)', [foster.id]));
	const claims = await Promise.all([claimFirstSignIn(pool, account('real')), claimFirstSignIn(pool, account('other'))]);
	expect(claims.filter(Boolean)).toEqual([{ id: foster.id, active: true }]);
	expect(await claimFirstSignIn(pool, account('later'))).toBeNull();
	expect((await history(pool, foster.id)).at(-1)).toMatchObject({ actor_kind: 'system', action: 'first sign-in linked' });
});
