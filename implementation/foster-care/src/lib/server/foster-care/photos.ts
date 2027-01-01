import type { Pool } from 'pg';
import { type Framing, readFraming, wholePhoto } from '../../framing.ts';
import { recordChange } from '../platform/change-history.ts';
import { type Transaction, transaction } from '../platform/database.ts';
import { describeDay, describeTime, parseLocalTime } from '../platform/dates.ts';
import { FileRefusedError, type ProcessingState, recordDocument, retryPreparation, type Size } from '../platform/documents.ts';
import type { Person } from '../platform/people.ts';
import { findFostered, type Resources } from './animals.ts';
import { can, requirePermission } from './permissions.ts';
import { InputError, NotFoundError, requireId } from './problems.ts';

/** A photo that can be shown. The addresses are made from the identifier. */
export interface ShownPhoto {
	id: string;
	/** What a screen reader says: the caption, or the animal's name and the date. */
	alt: string;
	sizes: { size: Size; width: number; height: number }[];
	framing: Framing;
}

export interface PhotoTile {
	id: string;
	state: ProcessingState;
	caption: string | null;
	pinned: boolean;
	photo: ShownPhoto | null;
}

export interface DayOfPhotos {
	label: string;
	photos: PhotoTile[];
}

const photoColumns = `
	ph.id, ph.animal_id AS "animalId", ph.caption, ph.removed_at AS "removedAt", d.processing_state AS state,
	u.occurred_at AS "occurredAt", a.name AS "animalName", p.pinned_photo_id = ph.id AS pinned,
	(SELECT json_agg(json_build_object('size', v.size, 'width', v.width, 'height', v.height) ORDER BY v.width, v.height, v.size DESC)
	 FROM platform.document_version v WHERE v.document_id = d.id) AS sizes,
	(SELECT json_build_object('turns', f.turns, 'x', f.x, 'y', f.y, 'width', f.width, 'height', f.height)
	 FROM foster_care.photo_framing f WHERE f.photo_id = ph.id) AS framing`;

const photoTables = `
	foster_care.update_photo ph
	JOIN foster_care.care_update u ON u.id = ph.update_id
	JOIN platform.document d ON d.id = ph.document_id
	JOIN platform.animal a ON a.id = ph.animal_id
	JOIN foster_care.foster_profile p ON p.animal_id = ph.animal_id`;

const newestFirst = `u.occurred_at DESC, u.recorded_at DESC, ph.id`;

function shownPhoto(row: any, timeZone: string): ShownPhoto | null {
	if (row.state !== 'ready' || !row.sizes) return null;
	return {
		id: row.id,
		alt: row.caption ?? `${row.animalName}, ${describeDay(row.occurredAt, timeZone)}`,
		sizes: row.sizes,
		framing: row.framing ?? wholePhoto
	};
}

const tile = (row: any, timeZone: string): PhotoTile => ({
	id: row.id,
	state: row.state,
	caption: row.caption,
	pinned: row.pinned === true,
	photo: shownPhoto(row, timeZone)
});

/** The photo belongs to a health issue or its check-ins. A resolved issue counts, and a removed one doesn't. */
const aboutAnIssue = `EXISTS (SELECT FROM foster_care.issue_update l JOIN foster_care.health_issue i ON i.id = l.issue_id
	WHERE l.update_id = ph.update_id AND i.removed_at IS NULL)`;

/**
 * Each animal's display photo: the pinned one, or the newest that can be shown. Photos of a
 * health issue are used only when there is no other.
 */
export async function displayPhotos(database: Pool, animalIds: string[], timeZone: string): Promise<Map<string, ShownPhoto>> {
	const { rows } = await database.query(
		`SELECT DISTINCT ON (ph.animal_id) ${photoColumns} FROM ${photoTables}
		 WHERE ph.animal_id = ANY($1) AND ph.removed_at IS NULL AND d.processing_state = 'ready'
		 ORDER BY ph.animal_id, (p.pinned_photo_id IS NOT DISTINCT FROM ph.id) DESC, ${aboutAnIssue}, ${newestFirst}`,
		[animalIds]
	);
	return new Map(rows.flatMap((row) => {
		const photo = shownPhoto(row, timeZone);
		return photo ? [[row.animalId as string, photo] as const] : [];
	}));
}

function byDay(rows: any[], timeZone: string, now: Date): DayOfPhotos[] {
	const days: DayOfPhotos[] = [];
	for (const row of rows) {
		const label = describeDay(row.occurredAt, timeZone, now);
		if (days.at(-1)?.label !== label) days.push({ label, photos: [] });
		days.at(-1)?.photos.push(tile(row, timeZone));
	}
	return days;
}

/** All of an animal's photos, newest first. */
export async function photosOfAnimal(database: Pool, animalId: string, timeZone: string) {
	const { rows } = await database.query(
		`SELECT ${photoColumns} FROM ${photoTables} WHERE ph.animal_id = $1 ORDER BY ${newestFirst}`,
		[animalId]
	);
	const visible = rows.filter((row) => !row.removedAt);
	return { photos: visible.map((row) => tile(row, timeZone)), removed: rows.length - visible.length, preparing: visible.some((row) => row.state === 'waiting') };
}

/** The photos that belong to one update, without removed ones. */
export async function photosOfUpdate(database: Pool, updateId: string, timeZone: string): Promise<PhotoTile[]> {
	const { rows } = await database.query(
		`SELECT ${photoColumns} FROM ${photoTables} WHERE ph.update_id = $1 AND ph.removed_at IS NULL ORDER BY ph.id`,
		[updateId]
	);
	return rows.map((row) => tile(row, timeZone));
}

/** The photos of several updates, by update. */
export async function photosOfUpdates(database: Pool, updateIds: string[], timeZone: string): Promise<Map<string, PhotoTile[]>> {
	const { rows } = await database.query(
		`SELECT ph.update_id AS "updateId", ${photoColumns} FROM ${photoTables} WHERE ph.update_id = ANY($1::uuid[]) AND ph.removed_at IS NULL ORDER BY ph.id`,
		[updateIds]
	);
	const photos = new Map<string, PhotoTile[]>();
	for (const row of rows) photos.set(row.updateId, [...(photos.get(row.updateId) ?? []), tile(row, timeZone)]);
	return photos;
}

/** The photos of an issue's check-ins, oldest first. They stay if a check-in is removed. */
export async function photosOfIssue(database: Pool, issueId: string, timeZone: string, now: Date) {
	const { rows } = await database.query(
		`SELECT ${photoColumns} FROM ${photoTables} JOIN foster_care.issue_update l ON l.update_id = u.id
		 WHERE l.issue_id = $1 AND ph.removed_at IS NULL ORDER BY u.occurred_at, u.recorded_at, ph.id`,
		[issueId]
	);
	return { days: byDay(rows, timeZone, now), preparing: rows.some((row) => row.state === 'waiting') };
}

// ---------------------------------------------------------------------------
// Adding

export interface NewPhoto {
	file: File;
	caption: string;
	/** "2026-12-31T14:05" in the organization's time zone. Blank means now. */
	taken: string;
	/** From "Adjust photo". Blank shows the whole photo. */
	framing?: string;
	requestKey: string;
	/** Adds the photo to an update that is already saved. It then has the update's time. */
	updateId?: string;
}

const captionLimit = 200;

/** Checked before a photo is received, so nobody sends a file they can't add. */
export async function requireCanAddPhotos({ database }: Pick<Resources, 'database'>, person: Person | null, animalId: string) {
	requirePermission(person, 'change photos', await findFostered(database, animalId));
}

/** Saves a photo. The same photo sent twice, such as after a lost connection, is saved once. */
export async function addPhoto(
	resources: Pick<Resources, 'database' | 'documents' | 'preparation' | 'settings'>,
	person: Person | null,
	animalId: string,
	photo: NewPhoto,
	now = new Date()
): Promise<{ id: string; state: ProcessingState }> {
	const { database, documents, preparation, settings } = resources;
	await requireCanAddPhotos(resources, person, animalId);
	if (!person) throw new NotFoundError();
	const requestKey = requireId(photo.requestKey);

	const caption = photo.caption.trim().replace(/\s+/g, ' ') || null;
	const problems: Record<string, string> = {};
	if (caption && [...caption].length > captionLimit) problems.caption = `Keep the caption to ${captionLimit} characters or fewer.`;
	let taken = photo.taken === '' ? now : parseLocalTime(photo.taken, settings.organization.timeZone);
	if (!taken || taken.getTime() < Date.UTC(1990, 0)) problems.taken = 'Check the date.';
	else if (taken > now) {
		// The phone's clock can be a little ahead.
		if (taken.getTime() - now.getTime() > 5 * 60_000) problems.taken = "The date can't be in the future.";
		taken = now;
	}
	const framing = photo.framing ? readFraming(photo.framing) : undefined;
	if (photo.framing && !framing) problems.framing = 'Adjust the photo again.';
	if (Object.keys(problems).length > 0) throw new InputError(problems);

	const earlier = await findSaved(database, animalId, requestKey);
	if (earlier) return earlier;

	const file = await documents.receive(photo.file.stream());
	try {
		const saved = await transaction(database, async (tx) => {
			await recordDocument(tx, file, person.id);
			const update = photo.updateId
				? await tx.query(
						`SELECT id, occurred_at AS "occurredAt" FROM foster_care.care_update
						 WHERE id = $1 AND animal_id = $2 AND removed_at IS NULL AND moved_to IS NULL FOR UPDATE`,
						[requireId(photo.updateId), animalId]
					)
				: await tx.query(
						`INSERT INTO foster_care.care_update (animal_id, recorded_by, request_key, occurred_at)
						 VALUES ($1, $2, $3, $4) RETURNING id, occurred_at AS "occurredAt"`,
						[animalId, person.id, requestKey, taken]
					);
			if (!update.rows[0]) throw new NotFoundError();
			const { rows } = await tx.query(
				`INSERT INTO foster_care.update_photo (update_id, animal_id, document_id, caption, request_key) VALUES ($1, $2, $3, $4, $5)
				 RETURNING id, (SELECT processing_state FROM platform.document WHERE id = $3) AS state`,
				[update.rows[0].id, animalId, file.id, caption, photo.updateId ? requestKey : null]
			);
			if (framing) await saveFraming(tx, rows[0].id, framing);
			await recordChange(tx, {
				actor: { kind: 'person', personId: person.id },
				entity: 'photo',
				entityId: rows[0].id,
				action: 'added',
				after: { animalId, caption, occurredAt: update.rows[0].occurredAt, ...(framing && { framing }) }
			});
			return rows[0];
		});
		void preparation.wake();
		return saved;
	} catch (problem) {
		await documents.discard(file);
		// The same photo was being saved twice at once, and the other one finished first.
		const other = isRepeat(problem) && (await findSaved(database, animalId, requestKey));
		if (other) return other;
		throw problem;
	}
}

const isRepeat = (problem: unknown) =>
	problem instanceof Error &&
	'constraint' in problem &&
	['care_update_request_key_key', 'update_photo_request_key_key'].includes(String(problem.constraint));

async function findSaved(database: Pool, animalId: string, requestKey: string) {
	const { rows } = await database.query(
		`SELECT ph.id, ph.animal_id AS "animalId", d.processing_state AS state FROM ${photoTables} WHERE u.request_key = $1 OR ph.request_key = $1`,
		[requestKey]
	);
	if (!rows[0]) return undefined;
	if (rows[0].animalId !== animalId) throw new NotFoundError();
	return { id: rows[0].id as string, state: rows[0].state as ProcessingState };
}

/** What to tell the person when a file was not accepted. */
export function describeRefusal(problem: FileRefusedError, maximumMegabytes: number): string {
	switch (problem.reason) {
		case 'too large':
			return `This photo is larger than ${maximumMegabytes} MB, so it wasn't saved. Try a smaller one.`;
		case 'wrong type':
			return "This isn't a photo Foster Care can use, so it wasn't saved. Choose a JPEG, PNG, or WebP photo.";
		case 'empty':
			return 'This file is empty. Choose the photo again.';
		case 'storage full':
			return "Photos can't be saved right now because storage is full. Please tell an Administrator.";
	}
}

// ---------------------------------------------------------------------------
// One photo

export interface PhotoPage extends PhotoTile {
	animal: { id: string; name: string };
	when: string;
	addedBy: string;
	removed: boolean;
	canChange: boolean;
	newer: string | null;
	older: string | null;
}

/** A removed photo is found only by people who could restore it. */
async function findPhoto(database: Pool | Transaction, person: Person | null, photoId: string) {
	requirePermission(person, 'view records');
	const { rows } = await database.query(
		`SELECT ${photoColumns}, ph.document_id AS "documentId",
			(SELECT name FROM platform.person WHERE id = u.recorded_by) AS "addedBy"
		 FROM ${photoTables} WHERE ph.id = $1`,
		[requireId(photoId)]
	);
	const row = rows[0];
	if (!row) throw new NotFoundError();
	const canChange = can(person, 'change photos', await findFostered(database, row.animalId));
	if (row.removedAt && !canChange) throw new NotFoundError();
	return { row, canChange };
}

export async function getPhotoPage(
	{ database, settings }: Resources,
	person: Person | null,
	animalId: string,
	photoId: string,
	now = new Date()
): Promise<PhotoPage> {
	const { row, canChange } = await findPhoto(database, person, photoId);
	if (row.animalId !== animalId) throw new NotFoundError();
	const { timeZone } = settings.organization;
	const order = await database.query(
		`SELECT ph.id FROM ${photoTables} WHERE ph.animal_id = $1 AND ph.removed_at IS NULL ORDER BY ${newestFirst}`,
		[animalId]
	);
	const position = order.rows.findIndex((other) => other.id === photoId);
	const neighbor = (step: number) => (position < 0 ? null : (order.rows[position + step]?.id ?? null));
	return {
		...tile(row, timeZone),
		animal: { id: row.animalId, name: row.animalName },
		when: `${describeDay(row.occurredAt, timeZone, now)}, ${describeTime(row.occurredAt, timeZone)}`,
		addedBy: row.addedBy,
		removed: row.removedAt !== null,
		canChange,
		newer: neighbor(-1),
		older: neighbor(1)
	};
}

export async function getRemovedPhotos({ database, settings }: Resources, person: Person | null, animalId: string) {
	requirePermission(person, 'change photos', await findFostered(database, animalId));
	const { rows } = await database.query(
		`SELECT ${photoColumns} FROM ${photoTables} WHERE ph.animal_id = $1 AND ph.removed_at IS NOT NULL ORDER BY ph.removed_at DESC, ph.id`,
		[animalId]
	);
	const animal = await database.query(`SELECT name FROM platform.animal WHERE id = $1`, [animalId]);
	return { name: animal.rows[0].name as string, photos: rows.map((row) => tile(row, settings.organization.timeZone)) };
}

export type PhotoChange = 'pin' | 'unpin' | 'remove' | 'restore';

/** Makes one change to a photo. Doing it twice changes nothing the second time. */
export async function changePhoto(
	{ database }: Pick<Resources, 'database'>,
	person: Person | null,
	animalId: string,
	photoId: string,
	change: PhotoChange
): Promise<void> {
	requirePermission(person, 'change photos', await findFostered(database, animalId));
	await transaction(database, async (tx) => {
		// Changes to one animal's photos happen one after another.
		const profile = await tx.query(
			`SELECT pinned_photo_id AS pinned FROM foster_care.foster_profile WHERE animal_id = $1 FOR UPDATE`,
			[animalId]
		);
		const { row } = await findPhoto(tx, person, photoId);
		if (row.animalId !== animalId) throw new NotFoundError();
		requirePermission(person, 'change photos', await findFostered(tx, animalId));

		const actor = { kind: 'person', personId: person.id } as const;
		const pinned: string | null = profile.rows[0].pinned;
		const setPin = async (photo: string | null) => {
			await tx.query(`UPDATE foster_care.foster_profile SET pinned_photo_id = $2 WHERE animal_id = $1`, [animalId, photo]);
			await recordChange(tx, {
				actor,
				entity: 'animal',
				entityId: animalId,
				action: photo ? 'photo pinned' : 'photo unpinned',
				before: { pinnedPhotoId: pinned },
				after: { pinnedPhotoId: photo }
			});
		};

		if (change === 'pin' && pinned !== photoId) {
			if (row.state !== 'ready' || row.removedAt) throw new InputError({ photo: "A photo that can't be shown can't be pinned." });
			await setPin(photoId);
		} else if (change === 'unpin' && pinned === photoId) {
			await setPin(null);
		} else if (change === 'remove' && !row.removedAt) {
			if (pinned === photoId) await setPin(null);
			await tx.query(`UPDATE foster_care.update_photo SET removed_at = now(), removed_by = $2 WHERE id = $1`, [photoId, person.id]);
			await recordChange(tx, { actor, entity: 'photo', entityId: photoId, action: 'removed' });
		} else if (change === 'restore' && row.removedAt) {
			await tx.query(`UPDATE foster_care.update_photo SET removed_at = NULL, removed_by = NULL WHERE id = $1`, [photoId]);
			await recordChange(tx, { actor, entity: 'photo', entityId: photoId, action: 'restored' });
		}
	});
}

async function saveFraming(tx: Transaction, photoId: string, { turns, x, y, width, height }: Framing): Promise<void> {
	await tx.query(
		`INSERT INTO foster_care.photo_framing (photo_id, turns, x, y, width, height) VALUES ($1, $2, $3, $4, $5, $6)
		 ON CONFLICT (photo_id) DO UPDATE SET turns = $2, x = $3, y = $4, width = $5, height = $6`,
		[photoId, turns, x, y, width, height]
	);
}

/** Changes how a photo is turned and framed. Its files stay as they are. */
export async function adjustPhoto(
	{ database }: Pick<Resources, 'database'>,
	person: Person | null,
	animalId: string,
	photoId: string,
	wanted: string
): Promise<void> {
	requirePermission(person, 'change photos', await findFostered(database, animalId));
	const framing = readFraming(wanted);
	if (!framing) throw new InputError({ framing: 'Adjust the photo again.' });
	await transaction(database, async (tx) => {
		await tx.query(`SELECT FROM foster_care.foster_profile WHERE animal_id = $1 FOR UPDATE`, [animalId]);
		const { row } = await findPhoto(tx, person, photoId);
		if (row.animalId !== animalId) throw new NotFoundError();
		requirePermission(person, 'change photos', await findFostered(tx, animalId));
		await saveFraming(tx, photoId, framing);
		await recordChange(tx, {
			actor: { kind: 'person', personId: person.id },
			entity: 'photo',
			entityId: photoId,
			action: 'adjusted',
			before: { framing: row.framing ?? wholePhoto },
			after: { framing }
		});
	});
}

export async function retryPhoto(
	{ database, preparation }: Pick<Resources, 'database' | 'preparation'>,
	person: Person | null,
	animalId: string,
	photoId: string
): Promise<void> {
	requirePermission(person, 'change photos', await findFostered(database, animalId));
	const { row } = await findPhoto(database, person, photoId);
	if (row.animalId !== animalId) throw new NotFoundError();
	await retryPreparation(database, row.documentId);
	void preparation.wake();
}

/** The file for one display version. There is no way to ask for the original. */
export async function readPhoto(
	{ database, documents }: Pick<Resources, 'database' | 'documents'>,
	person: Person | null,
	photoId: string,
	size: string
): Promise<{ checksum: string; read: () => Promise<Buffer> }> {
	const { row } = await findPhoto(database, person, photoId);
	const { rows } = await database.query(
		`SELECT size, checksum FROM platform.document_version WHERE document_id = $1 AND size = $2`,
		[row.documentId, size]
	);
	const version = rows[0];
	if (!version) throw new NotFoundError();
	return { checksum: version.checksum, read: () => documents.readVersion(row.documentId, version.size) };
}
