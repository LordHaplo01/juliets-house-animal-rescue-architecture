import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { expect, test } from 'vitest';
import { getAnimalPage } from '../../src/lib/server/foster-care/animals.ts';
import { getHome } from '../../src/lib/server/foster-care/home.ts';
import { NotAllowedError } from '../../src/lib/server/foster-care/permissions.ts';
import { addPhoto, adjustPhoto, changePhoto, getPhotoPage, getRemovedPhotos, readPhoto, retryPhoto } from '../../src/lib/server/foster-care/photos.ts';
import { InputError, NotFoundError } from '../../src/lib/server/foster-care/problems.ts';
import type { Person } from '../../src/lib/server/platform/people.ts';
import { PhotoPreparation } from '../../src/lib/server/platform/photo-preparation.ts';
import { history } from '../support/database.ts';
import { useFosterCare } from '../support/foster-care.ts';
import { asFile, findHidden, heic, phonePhoto, webpSections } from '../support/photos.ts';

const care = useFosterCare();
const { resources } = care;

const plain = (color = '#88aa66', width = 600, height = 400) =>
	sharp({ create: { width, height, channels: 3, background: color } }).jpeg().toBuffer();

async function add(person: Person, animal: string, contents: Buffer, more: { caption?: string; taken?: string; requestKey?: string } = {}) {
	const saved = await addPhoto(resources, person, animal, { file: asFile(contents), caption: '', taken: '', requestKey: randomUUID(), ...more });
	await resources.preparation.wake();
	return saved.id;
}

const read = async (person: Person | null, photo: string, size = 'large') => (await readPhoto(resources, person, photo, size)).read();
const documentOf = async (photo: string) =>
	(
		await resources.database.query(
			`SELECT d.* FROM platform.document d JOIN foster_care.update_photo p ON p.document_id = d.id WHERE p.id = $1`,
			[photo]
		)
	).rows[0];

test.each(['jpeg', 'png', 'webp'] as const)('a %s with a location is shown without it, upright and in standard color', async (format) => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const original = await phonePhoto(format);
	// The test means something only if the location is really there.
	const before = await sharp(original).metadata();
	expect(findHidden(original).length).toBeGreaterThan(0);
	expect([before.exif, before.xmp, before.icc, before.orientation].every(Boolean)).toBe(true);
	const photo = await add(foster, animal, original);

	for (const [size, height] of [['small', 320], ['medium', 960], ['large', 1200]] as const) {
		const shown = await read(foster, photo, size);
		const after = await sharp(shown).metadata();
		expect(after).toMatchObject({ format: 'webp', height, space: 'srgb' });
		expect([after.exif, after.xmp, after.icc, after.iptc, after.orientation]).toEqual([undefined, undefined, undefined, undefined, undefined]);
		expect(findHidden(shown)).toEqual([]);
		expect(webpSections(shown).filter((section) => !['VP8', 'VP8L', 'VP8X', 'ALPH'].includes(section))).toEqual([]);
		// Turned upright: red at the top and blue at the bottom.
		const pixel = async (top: number) => [...(await sharp(shown).extract({ left: 5, top, width: 1, height: 1 }).raw().toBuffer())];
		const [red = [], blue = []] = [await pixel(5), await pixel(height - 6)];
		expect((red[0] ?? 0) > 150 && (red[2] ?? 0) < 90).toBe(true);
		expect((blue[2] ?? 0) > 150 && (blue[0] ?? 0) < 90).toBe(true);
	}

	// The original is kept exactly, and nothing about its contents or name is in the database.
	const document = await documentOf(photo);
	const kept = readFileSync(join(care.directory, 'originals', document.id));
	expect(kept.equals(original)).toBe(true);
	expect(document.checksum).toBe(createHash('sha256').update(original).digest('hex'));
	const everything = await resources.database.query(
		`SELECT (SELECT json_agg(d) FROM platform.document d)::text || (SELECT json_agg(c) FROM platform.change_event c)::text
			|| (SELECT json_agg(p) FROM foster_care.update_photo p)::text AS text`
	);
	expect(findHidden(Buffer.from(everything.rows[0].text))).toEqual([]);
	expect(everything.rows[0].text).not.toContain('private file name');
	// The original can't be asked for.
	for (const size of ['original', 'originals', '', '../originals', 'large.webp']) {
		await expect(read(foster, photo, size)).rejects.toBeInstanceOf(NotFoundError);
	}
});

test('keeps a HEIC photo without showing it, and never uses it as the display photo', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const shown = await add(foster, animal, await plain());
	const photo = await add(foster, animal, heic);
	const page = await getAnimalPage(resources, foster, animal);
	expect(page.photo?.id).toBe(shown);
	expect(page.days[0]?.photos[0]).toMatchObject({ id: photo, state: 'unsupported', photo: null });
	expect(page.preparing).toBe(false);
	expect((await documentOf(photo)).original_type).toBe('image/heic');
	await expect(read(foster, photo)).rejects.toBeInstanceOf(NotFoundError);
	await expect(changePhoto(resources, foster, animal, photo, 'pin')).rejects.toBeInstanceOf(InputError);
});

test('refuses files that are not photos or are too large, and leaves nothing behind', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const before = care.files('originals').length;
	const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
	const gif = Buffer.from('GIF89a\x01\0\x01\0');
	for (const [contents, reason] of [
		[Buffer.from('<script>alert(1)</script>'), 'wrong type'],
		[svg, 'wrong type'],
		[gif, 'wrong type'],
		[Buffer.alloc(0), 'empty'],
		[Buffer.concat([await plain(), Buffer.alloc(1024 ** 2)]), 'too large']
	] as const) {
		await expect(add(foster, animal, contents)).rejects.toMatchObject({ name: 'FileRefusedError', reason });
	}
	expect(care.files('originals')).toHaveLength(before);
	expect(care.files('incoming')).toEqual([]);
	expect((await getAnimalPage(resources, foster, animal)).days).toEqual([]);
});

test('a photo that can’t be prepared is kept, and can be tried again', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const damaged = (await plain()).subarray(0, 400);
	const enormous = await sharp({ create: { width: 2100, height: 2000, channels: 3, background: '#fff' } }).png().toBuffer();
	// A program hidden behind the first bytes of a photo is never read as anything else.
	const disguised = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')]);
	for (const contents of [damaged, enormous, disguised]) {
		const photo = await add(foster, animal, contents);
		expect(await getPhotoPage(resources, foster, animal, photo)).toMatchObject({ state: 'failed', photo: null });
		expect(readFileSync(join(care.directory, 'originals', (await documentOf(photo)).id)).equals(contents)).toBe(true);
		await retryPhoto(resources, foster, animal, photo);
		expect((await documentOf(photo)).processing_state).toMatch(/waiting|failed/);
		await resources.preparation.wake();
		expect((await documentOf(photo)).processing_state).toBe('failed');
	}
});

test('preparation is stopped if it takes too long, and waiting photos are picked up after a restart', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const asleep = { wake: async () => {} } as unknown as PhotoPreparation;
	const photo = { file: asFile(await plain()), caption: '', taken: '', requestKey: randomUUID() };
	const { id } = await addPhoto({ ...resources, preparation: asleep }, foster, animal, photo);
	expect(await getAnimalPage(resources, foster, animal)).toMatchObject({ preparing: true, photo: null });
	expect((await getHome(resources, foster)).animals[0]).toMatchObject({ status: 'Added today', photo: null });

	await new PhotoPreparation(resources.database, resources.documents, 4, 1).wake();
	expect((await documentOf(id)).processing_state).toBe('failed');
	await retryPhoto({ ...resources, preparation: asleep }, foster, animal, id);
	await new PhotoPreparation(resources.database, resources.documents, 4).wake();
	expect((await documentOf(id)).processing_state).toBe('ready');
	expect((await getHome(resources, foster)).animals[0]).toMatchObject({ status: 'New photo today', photo: { id } });
});

test('the preparation program is given no secrets', async () => {
	const source = readFileSync('src/lib/server/platform/photo-preparation.ts', 'utf8');
	expect(source).toContain("env: process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}");
	expect(readFileSync('workers/prepare-photo.ts', 'utf8').replace(/\/\/.*/g, '')).not.toMatch(/keepMetadata|keepExif|keepXmp|keepIccProfile|withMetadata|withExif|process\.env/);
});

test('the same photo sent twice is saved once', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const photo = { file: asFile(await plain()), caption: 'Once', taken: '', requestKey: randomUUID() };
	const before = care.files('originals').length;
	const saved = await Promise.all([1, 2, 3].map(() => addPhoto(resources, foster, animal, photo)));
	await resources.preparation.wake();
	expect(new Set(saved.map((item) => item.id)).size).toBe(1);
	expect((await addPhoto(resources, foster, animal, photo)).id).toBe(saved[0]?.id);
	expect(care.files('originals')).toHaveLength(before + 1);
	const other = await care.animal(foster);
	await expect(addPhoto(resources, foster, other, photo)).rejects.toBeInstanceOf(NotFoundError);
});

test('photos are listed by the day they were taken, and the newest is shown unless one is pinned', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster, { name: 'Dated' });
	const now = new Date('2026-07-01T16:00:00Z');
	const at = async (taken: string, caption = '') => {
		const photo = { file: asFile(await plain()), caption, taken, requestKey: randomUUID() };
		const { id } = await addPhoto(resources, foster, animal, photo, now);
		await resources.preparation.wake();
		return id;
	};
	const newest = await at('2026-07-01T09:00', '  On the   sofa ');
	const older = await at('2025-12-24T10:00');
	const middle = await at('2026-06-30T23:59');
	const read = () => getAnimalPage(resources, foster, animal, now);
	const page = await read();
	expect(page.days.map((day) => [day.label, day.photos.map((item) => item.id)])).toEqual([
		['Today', [newest]],
		['Yesterday', [middle]],
		['December 24, 2025', [older]]
	]);
	expect(page.photo).toMatchObject({ id: newest, alt: 'On the sofa' });
	expect(page.days[1]?.photos[0]?.photo?.alt).toMatch(/^Dated, /);

	await changePhoto(resources, foster, animal, older, 'pin');
	await changePhoto(resources, foster, animal, older, 'pin');
	expect((await read()).photo?.id).toBe(older);
	// Home is ordered by the newest photo, even when another is pinned.
	expect((await getHome(resources, foster, now)).animals[0]).toMatchObject({ status: 'New photo today', photo: { id: older } });
	await changePhoto(resources, foster, animal, middle, 'unpin');
	expect((await read()).photo?.id).toBe(older);
	await changePhoto(resources, foster, animal, older, 'unpin');
	expect((await read()).photo?.id).toBe(newest);
	expect(await getPhotoPage(resources, foster, animal, middle, now)).toMatchObject({ newer: newest, older, when: 'Yesterday, 11:59 PM', addedBy: foster.name });

	const events = (await history(resources.database, animal)).slice(2);
	expect(events.map((event) => [event.action, event.before, event.after])).toEqual([
		['photo pinned', { pinnedPhotoId: null }, { pinnedPhotoId: older }],
		['photo unpinned', { pinnedPhotoId: older }, { pinnedPhotoId: null }]
	]);

	const refuse = async (more: object) =>
		expect(addPhoto(resources, foster, animal, { file: asFile(await plain()), caption: '', taken: '', requestKey: randomUUID(), ...more }, now)).rejects.toBeInstanceOf(InputError);
	await refuse({ taken: '2026-07-02T09:00' });
	await refuse({ taken: 'someday' });
	await refuse({ taken: '1950-01-01T00:00' });
	await refuse({ caption: 'x'.repeat(201) });
});

test('a removed photo is hidden from everyone who can’t restore it', async () => {
	const foster = await care.person('foster');
	const visitor = await care.person();
	const animal = await care.animal(foster);
	const first = await add(foster, animal, await plain(), { taken: '2026-01-01T10:00' });
	const second = await add(foster, animal, await plain());
	await changePhoto(resources, foster, animal, first, 'pin');
	expect(await read(visitor, first, 'small')).toBeInstanceOf(Buffer);

	await changePhoto(resources, foster, animal, first, 'remove');
	await changePhoto(resources, foster, animal, first, 'remove');
	const page = await getAnimalPage(resources, foster, animal);
	expect(page).toMatchObject({ removed: 1, photo: { id: second } });
	expect(page.days.flatMap((day) => day.photos).map((item) => item.id)).toEqual([second]);
	expect((await getRemovedPhotos(resources, foster, animal)).photos.map((item) => item.id)).toEqual([first]);
	expect((await getAnimalPage(resources, visitor, animal)).removed).toBe(0);
	await expect(read(visitor, first, 'small')).rejects.toBeInstanceOf(NotFoundError);
	await expect(getPhotoPage(resources, visitor, animal, first)).rejects.toBeInstanceOf(NotFoundError);
	await expect(getRemovedPhotos(resources, visitor, animal)).rejects.toBeInstanceOf(NotAllowedError);
	await expect(changePhoto(resources, foster, animal, first, 'pin')).rejects.toBeInstanceOf(InputError);
	expect(existsSync(join(care.directory, 'originals', (await documentOf(first)).id))).toBe(true);

	await changePhoto(resources, foster, animal, first, 'restore');
	expect(await getAnimalPage(resources, foster, animal)).toMatchObject({ removed: 0, photo: { id: second } });
	expect((await history(resources.database, first)).map((event) => event.action)).toEqual(['added', 'removed', 'restored']);
});

test('only the right people can add or change photos', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const photo = await add(foster, animal, await plain());
	const before = care.files('originals').length;
	for (const person of [await care.person('foster'), await care.person(), null]) {
		await expect(add(person as Person, animal, await plain())).rejects.toBeInstanceOf(NotAllowedError);
		for (const change of ['pin', 'unpin', 'remove', 'restore'] as const) {
			await expect(changePhoto(resources, person, animal, photo, change)).rejects.toBeInstanceOf(NotAllowedError);
		}
		await expect(retryPhoto(resources, person, animal, photo)).rejects.toBeInstanceOf(NotAllowedError);
	}
	expect(care.files('originals')).toHaveLength(before);
	await expect(read(null, photo)).rejects.toBeInstanceOf(NotAllowedError);
	for (const role of ['health_director', 'administrator'] as const) {
		const person = await care.person(role);
		await add(person, animal, await plain());
		await changePhoto(resources, person, animal, photo, 'pin');
		await changePhoto(resources, person, animal, photo, 'unpin');
	}
	// A foster can't reach another foster's photo by way of their own animal.
	const other = await care.person('foster');
	const own = await care.animal(other);
	for (const change of ['pin', 'remove'] as const) {
		await expect(changePhoto(resources, other, own, photo, change)).rejects.toBeInstanceOf(NotFoundError);
	}
	await expect(getPhotoPage(resources, other, own, photo)).rejects.toBeInstanceOf(NotFoundError);
	await expect(
		resources.database.query(`UPDATE foster_care.foster_profile SET pinned_photo_id = $1 WHERE animal_id = $2`, [photo, own])
	).rejects.toMatchObject({ code: '23503' });
});

test('an adjustment is saved beside the photo, and no file changes', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const first = '1,0.10000,0.20000,0.50000,0.40000';
	const saved = { turns: 1, x: 0.1, y: 0.2, width: 0.5, height: 0.4 };
	const added = await addPhoto(resources, foster, animal, { file: asFile(await phonePhoto('jpeg')), caption: '', taken: '', framing: first, requestKey: randomUUID() });
	const photo = await add(foster, animal, await phonePhoto('jpeg'));
	const files = () =>
		['originals', 'display'].flatMap((folder) =>
			care.files(folder).map((name) => `${name} ${createHash('sha256').update(readFileSync(join(care.directory, folder, name))).digest('hex')}`)
		);
	const before = files();
	const framing = async (id: string) => (await getPhotoPage(resources, foster, animal, id)).photo?.framing;
	expect(await framing(added.id)).toEqual(saved);
	const whole = { turns: 0, x: 0, y: 0, width: 1, height: 1 };
	expect(await framing(photo)).toEqual(whole);

	await adjustPhoto(resources, foster, animal, photo, first);
	expect(await framing(photo)).toEqual(saved);
	await changePhoto(resources, foster, animal, photo, 'pin');
	expect((await getAnimalPage(resources, foster, animal)).photo?.framing).toEqual(saved);
	expect((await getHome(resources, foster)).animals[0]?.photo?.framing).toEqual(saved);
	await adjustPhoto(resources, foster, animal, photo, '0,0.00000,0.00000,1.00000,1.00000');
	expect(await framing(photo)).toEqual(whole);
	expect((await history(resources.database, photo)).filter((event) => event.action === 'adjusted').map((event) => [event.before, event.after])).toEqual([
		[{ framing: whole }, { framing: saved }],
		[{ framing: saved }, { framing: whole }]
	]);
	expect(files()).toEqual(before);

	await expect(adjustPhoto(resources, foster, animal, photo, 'anything')).rejects.toBeInstanceOf(InputError);
	for (const person of [await care.person('foster'), await care.person(), null]) {
		await expect(adjustPhoto(resources, person, animal, photo, first)).rejects.toBeInstanceOf(NotAllowedError);
	}
	const other = await care.person('foster');
	await expect(adjustPhoto(resources, other, await care.animal(other), photo, first)).rejects.toBeInstanceOf(NotFoundError);
});

test('the application account can’t delete records or change what was uploaded', async () => {
	const denied = { code: '42501' };
	for (const sql of [
		'DELETE FROM platform.animal',
		'DELETE FROM platform.document',
		'DELETE FROM foster_care.update_photo',
		'DELETE FROM foster_care.care_update',
		'UPDATE foster_care.metric_entry SET value = value',
		'DELETE FROM foster_care.photo_framing',
		`UPDATE platform.document SET checksum = checksum`,
		`UPDATE foster_care.care_update SET recorded_by = recorded_by`,
		`UPDATE foster_care.update_photo SET document_id = document_id`,
		`UPDATE foster_care.foster_profile SET request_key = request_key`
	]) {
		await expect(resources.database.query(sql), sql).rejects.toMatchObject(denied);
	}
});

test('photos are never deleted automatically, only unfinished uploads', async () => {
	const foster = await care.person('foster');
	const animal = await care.animal(foster);
	const document = (await documentOf(await add(foster, animal, await plain()))).id;
	const place = (folder: string, name: string, days: number) => {
		const path = join(care.directory, folder, name);
		if (!existsSync(path)) writeFileSync(path, 'x');
		const time = new Date(Date.now() - days * 86_400_000);
		utimesSync(path, time, time);
		return path;
	};
	const kept = [place('originals', randomUUID(), 2), place('originals', document, 5), place('incoming', randomUUID(), 0.5)];
	const unfinished = place('incoming', randomUUID(), 2);
	expect(await resources.documents.checkFiles(resources.database)).toEqual({ unrecorded: 1 });
	expect([...kept, unfinished].map((path) => existsSync(path))).toEqual([true, true, true, false]);
});
