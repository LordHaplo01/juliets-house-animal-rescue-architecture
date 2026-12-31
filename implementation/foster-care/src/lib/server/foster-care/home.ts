import type { Person } from '../platform/people.ts';
import { latestFoster, type Resources, shortStatus } from './animals.ts';
import { can, requirePermission } from './permissions.ts';
import { displayPhotos, type ShownPhoto } from './photos.ts';

export interface AnimalCard {
	id: string;
	name: string;
	status: string;
	photo: ShownPhoto | null;
	canAddPhoto: boolean;
}

export interface Home {
	personName: string;
	/** The person's own animals. The first has the newest photo. */
	animals: AnimalCard[];
	/** Everyone who is signed in can view every animal, so these are listed separately. */
	others: AnimalCard[];
	canAddAnimal: boolean;
}

export async function getHome(
	{ database, settings }: Pick<Resources, 'database' | 'settings'>,
	person: Person | null,
	now = new Date()
): Promise<Home> {
	requirePermission(person, 'view records');
	const { timeZone } = settings.organization;
	const { rows } = await database.query(
		`SELECT a.id, a.name, a.created_at AS "addedAt", ${latestFoster} AS "fosterId", newest.occurred_at AS photo,
			latest.occurred_at AS update, coalesce(latest.weighed, false) AS weighed
		 FROM platform.animal a JOIN foster_care.foster_profile p ON p.animal_id = a.id
		 LEFT JOIN LATERAL (
			SELECT u.occurred_at, u.recorded_at FROM foster_care.update_photo ph
			JOIN foster_care.care_update u ON u.id = ph.update_id
			JOIN platform.document d ON d.id = ph.document_id
			WHERE ph.animal_id = a.id AND ph.removed_at IS NULL AND d.processing_state = 'ready'
			ORDER BY u.occurred_at DESC, u.recorded_at DESC LIMIT 1
		 ) newest ON true
		 LEFT JOIN LATERAL (
			SELECT u.occurred_at, EXISTS (SELECT FROM foster_care.metric_entry m WHERE m.update_id = u.id AND m.metric = 'weight') AS weighed
			FROM foster_care.care_update u WHERE u.animal_id = a.id AND u.removed_at IS NULL AND u.moved_to IS NULL
				AND (u.note IS NOT NULL OR EXISTS (SELECT FROM foster_care.metric_entry m WHERE m.update_id = u.id))
			ORDER BY u.occurred_at DESC, u.recorded_at DESC LIMIT 1
		 ) latest ON true
		 ORDER BY newest.occurred_at DESC NULLS LAST, newest.recorded_at DESC NULLS LAST, a.created_at DESC, a.id`
	);
	const photos = await displayPhotos(database, rows.map((row) => row.id), timeZone);
	const cards = (wanted: typeof rows): AnimalCard[] =>
		wanted.map((row) => ({
			id: row.id,
			name: row.name,
			status: shortStatus({ photo: row.photo, update: row.update, weighed: row.weighed }, row.addedAt, timeZone, now),
			photo: photos.get(row.id) ?? null,
			canAddPhoto: can(person, 'change photos', row)
		}));
	return {
		personName: person.name,
		animals: cards(rows.filter((row) => row.fosterId === person.id)),
		others: cards(rows.filter((row) => row.fosterId !== person.id)),
		canAddAnimal: can(person, 'add animal')
	};
}
