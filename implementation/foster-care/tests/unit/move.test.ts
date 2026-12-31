import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, inject, test } from 'vitest';
import { withClient } from '../../scripts/postgres.ts';
import { importRecordFile, isEmpty, startingSettings, writeRecordFile, writeSettings } from '../../scripts/record-file.ts';
import { getAnimalPage } from '../../src/lib/server/foster-care/animals.ts';
import { addPhoto } from '../../src/lib/server/foster-care/photos.ts';
import { openDatabase } from '../../src/lib/server/platform/database.ts';
import { claimFirstSignIn, findLinkedPerson, linkSignIn, rememberUnlinkedAccount } from '../../src/lib/server/platform/sign-in-links.ts';
import { parseSettings } from '../../src/lib/server/platform/settings.ts';
import { history } from '../support/database.ts';
import { useFosterCare } from '../support/foster-care.ts';
import { asFile, phonePhoto } from '../support/photos.ts';
import { createTestDatabase } from '../support/temporary-cluster.ts';

const care = useFosterCare();
const folder = mkdtempSync(join(tmpdir(), 'foster-care-move-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));
const settings = 'organization: { name: "Test Rescue", timeZone: Etc/UTC }\nsessions: { idleDays: 14, maximumDays: 90 }\n';
const operator = { kind: 'operator' } as const;

test('a record moves whole into an empty database, and the first sign-in is linked once', async () => {
	const { resources } = care;
	const foster = await care.person('foster');
	const local = { issuer: 'http://localhost:5174', subject: 'made-up' };
	await linkSignIn(resources.database, await rememberUnlinkedAccount(resources.database, local), foster.id, operator);
	const animal = await care.animal(foster, { name: 'Test "Kitten" é', markings: 'White chin' });
	const photo = await addPhoto(resources, foster, animal, {
		file: asFile(await phonePhoto('jpeg')), caption: 'First day', taken: '', requestKey: randomUUID()
	});
	await resources.preparation.wake();

	const file = join(folder, 'record.gz');
	const packed = await care.owner((client) => writeRecordFile(file, client, { photoDirectory: care.directory, settings, person: foster.id }));
	expect(packed.photos).toBe(4);
	expect(packed.totals['platform.animal']?.rows).toBe(1);

	const target = await createTestDatabase(inject('cluster'), { migrated: true });
	const to = { photoDirectory: join(folder, 'photos'), settingsFile: join(folder, 'settings.yaml') };
	writeSettings(to.settingsFile, startingSettings('Etc/UTC'));
	expect(parseSettings(readFileSync(to.settingsFile, 'utf8')).organization.name).toBe('Foster Care');

	// Part of a file, such as after a copy that was interrupted, leaves everything empty.
	const whole = readFileSync(file);
	for (const [name, contents] of [['part.gz', whole.subarray(0, whole.length / 2)], ['other.gz', Buffer.from('not a record')]] as const) {
		writeFileSync(join(folder, name), contents);
		await expect(withClient(target.migration, (client) => importRecordFile(join(folder, name), client, to))).rejects.toThrow(/incomplete or damaged/);
	}
	expect(await withClient(target.migration, isEmpty)).toBe(true);

	await withClient(target.migration, (client) => importRecordFile(file, client, to));
	expect(readFileSync(to.settingsFile, 'utf8')).toBe(settings);
	for (const kind of ['originals', 'display']) {
		const names = readdirSync(join(care.directory, kind));
		expect(readdirSync(join(to.photoDirectory, kind))).toEqual(names);
		for (const name of names) {
			expect(readFileSync(join(to.photoDirectory, kind, name)).equals(readFileSync(join(care.directory, kind, name)))).toBe(true);
		}
	}
	await expect(withClient(target.migration, (client) => importRecordFile(file, client, to))).rejects.toThrow(/not empty/);

	const pool = openDatabase(target.app);
	try {
		const moved = { ...resources, database: pool };
		expect(await getAnimalPage(moved, foster, animal)).toEqual(await getAnimalPage(resources, foster, animal));
		expect(await history(pool, photo.id)).toEqual(await history(resources.database, photo.id));

		// The sign-in from the other computer does not work here.
		expect(await findLinkedPerson(pool, local)).toBeNull();
		const real = { issuer: 'https://sign-in.example/', subject: 'real' };
		const other = { issuer: 'https://sign-in.example/', subject: 'other' };
		const claims = await Promise.all([claimFirstSignIn(pool, real), claimFirstSignIn(pool, other)]);
		expect(claims.filter(Boolean)).toEqual([{ id: foster.id, active: true }]);
		expect(await claimFirstSignIn(pool, { ...real, subject: 'later' })).toBeNull();
		expect((await history(pool, foster.id)).at(-1)).toMatchObject({ actor_kind: 'system', action: 'first sign-in linked' });
	} finally {
		await pool.end();
	}
});

test('without a moved record, nobody is linked automatically', async () => {
	expect(await claimFirstSignIn(care.resources.database, { issuer: 'https://sign-in.example/', subject: 'anyone' })).toBeNull();
});
