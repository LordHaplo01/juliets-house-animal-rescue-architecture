import { describeWeight } from '../../weight.ts';
import { describeDayBriefly } from '../platform/dates.ts';
import type { Person } from '../platform/people.ts';
import { latestFoster, type Resources, shortStatus } from './animals.ts';
import type { IssueName } from './issue-links.ts';
import { can, requirePermission } from './permissions.ts';
import { displayPhotos, type ShownPhoto } from './photos.ts';
import { describeWhen, entriesOf, summarize } from './updates.ts';
import { latestChange, weightsOf } from './weights.ts';

export interface AnimalCard {
	id: string;
	name: string;
	status: string;
	photo: ShownPhoto | null;
	/** Nobody fosters it yet. */
	needsFoster: boolean;
	canAddPhoto: boolean;
	canAddUpdate: boolean;
	weight: { text: string; when: string; change: string | null } | null;
	/** Health issues that are not resolved, open ones first */
	issues: (IssueName & { status: 'open' | 'watching' })[];
}

/** One of the newest updates or photos */
export interface Activity {
	id: string;
	name: string;
	/** "ate well, playful" or "has a photo", after the name */
	text: string;
	when: string;
}

export interface Home {
	/** Animals without a foster, for Administrators, who can assign one. Everyone else sees them with the others. */
	needsFoster: AnimalCard[];
	/** The person's own animals. The first has the newest photo. */
	animals: AnimalCard[];
	/** Everyone who is signed in can view every animal, so these are listed separately. */
	others: AnimalCard[];
	/** From the person's own animals, newest first */
	recent: Activity[];
	canAddAnimal: boolean;
}

const recentActivity = 8;

export async function getHome(
	{ database, settings }: Pick<Resources, 'database' | 'settings'>,
	person: Person | null,
	now = new Date()
): Promise<Home> {
	requirePermission(person, 'view records');
	const { timeZone, units } = settings.organization;
	const { rows } = await database.query(
		`SELECT a.id, a.name, a.created_at AS "addedAt", ${latestFoster} AS "fosterId", newest.occurred_at AS photo,
			latest.occurred_at AS update, coalesce(latest.weighed, false) AS weighed,
			(SELECT coalesce(json_agg(json_build_object('id', i.id, 'title', i.title, 'status', i.status) ORDER BY i.status = 'watching', i.recorded_at DESC, i.id), '[]'::json)
			 FROM foster_care.health_issue i WHERE i.animal_id = a.id AND i.removed_at IS NULL AND i.status <> 'resolved') AS issues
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
	const weights = await weightsOf(database, rows.map((row) => row.id), timeZone);
	const lastWeight = (id: string): AnimalCard['weight'] => {
		const own = weights.get(id) ?? [];
		const latest = own.at(-1);
		return (
			latest && {
				text: describeWeight(latest.grams, units.weight),
				when: describeDayBriefly(latest.at, timeZone, now),
				change: latestChange(own, units.weight)
			}
		) ?? null;
	};
	const cards = (wanted: typeof rows): AnimalCard[] =>
		wanted.map((row) => ({
			id: row.id,
			name: row.name,
			status: shortStatus({ photo: row.photo, update: row.update, weighed: row.weighed }, row.addedAt, timeZone, now),
			photo: photos.get(row.id) ?? null,
			needsFoster: row.fosterId === null,
			canAddPhoto: can(person, 'change photos', row),
			canAddUpdate: can(person, 'change updates', row),
			weight: lastWeight(row.id),
			issues: row.issues
		}));
	const own = rows.filter((row) => row.fosterId === person.id);
	// Photos stay when their update is removed, and a moved update counts for the other animal.
	const newest = await database.query(
		`SELECT * FROM (
			SELECT u.id, a.name, u.occurred_at AS "occurredAt", u.recorded_at AS "recordedAt", u.removed_at IS NULL AND u.note IS NOT NULL AS noted,
				CASE WHEN u.removed_at IS NULL THEN ${entriesOf} ELSE '[]'::json END AS entries,
				(SELECT count(*)::int FROM foster_care.update_photo ph WHERE ph.update_id = u.id AND ph.removed_at IS NULL) AS photos
			FROM foster_care.care_update u JOIN platform.animal a ON a.id = u.animal_id
			WHERE u.animal_id = ANY($1::uuid[]) AND u.moved_to IS NULL
		 ) r WHERE r.noted OR r.photos > 0 OR json_array_length(r.entries) > 0
		 ORDER BY r."occurredAt" DESC, r."recordedAt" DESC, r.id LIMIT $2`,
		[own.map((row) => row.id), recentActivity]
	);
	const recent = newest.rows.map((row): Activity => {
		const photos = row.photos && `has ${row.photos === 1 ? 'a photo' : `${row.photos} photos`}`;
		const text = summarize(row.entries, settings) || photos || 'was updated';
		return { id: row.id, name: row.name, text, when: describeWhen(row.occurredAt, timeZone, now) };
	});
	const assigns = can(person, 'choose foster');
	return {
		needsFoster: cards(rows.filter((row) => assigns && row.fosterId === null)),
		animals: cards(own),
		others: cards(rows.filter((row) => row.fosterId !== person.id && !(assigns && row.fosterId === null))),
		recent,
		canAddAnimal: can(person, 'add animal')
	};
}
