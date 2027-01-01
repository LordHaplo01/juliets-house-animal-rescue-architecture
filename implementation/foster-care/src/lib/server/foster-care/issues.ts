import type { Pool } from 'pg';
import { recordChange } from '../platform/change-history.ts';
import { type Transaction, transaction } from '../platform/database.ts';
import { dateIn, describeDate, describeDayBriefly, parseDate } from '../platform/dates.ts';
import type { Person } from '../platform/people.ts';
import { findFostered, type Resources } from './animals.ts';
import { changeLink } from './issue-links.ts';
import { can, requirePermission } from './permissions.ts';
import { type DayOfPhotos, type PhotoTile, photosOfIssue, photosOfUpdates } from './photos.ts';
import { ChangedElsewhereError, InputError, NotFoundError, requireId } from './problems.ts';
import { describeEntries, describeWhen, entriesOf, type Line, visibleUpdate } from './updates.ts';

type Store = Pick<Resources, 'database' | 'settings'>;

export const issueStatuses = { open: 'Open', watching: 'Watching', resolved: 'Resolved' } as const;
export type IssueStatus = keyof typeof issueStatuses;
const contagiousAnswers = { yes: 'Yes', no: 'No', not_sure: 'Not sure' } as const;

// ---------------------------------------------------------------------------
// Reading what a person typed

export const issueFieldNames = [
	'title',
	'started',
	'bodyArea',
	'description',
	'vet',
	'vetSeen',
	'contagious',
	'requestKey',
	'version'
] as const;
export type IssueFields = Partial<Record<(typeof issueFieldNames)[number], string>>;

interface Issue {
	title: string;
	startedOn: string | null;
	bodyArea: string | null;
	description: string | null;
	seenByVet: boolean | null;
	vetSeenOn: string | null;
	contagious: keyof typeof contagiousAnswers | null;
}

/** Only the title is required. */
function readIssue(fields: IssueFields, today: string): Issue {
	const problems: Record<string, string> = {};
	const line = (name: 'title' | 'bodyArea') => {
		const value = (fields[name] ?? '').trim().replace(/\s+/g, ' ');
		if ([...value].length > 60) problems[name] = 'Keep this to 60 characters or fewer.';
		return value || null;
	};
	const day = (name: 'started' | 'vetSeen') => {
		const typed = (fields[name] ?? '').trim();
		if (typed === '') return null;
		const date = parseDate(typed);
		if (!date || date < '1990') problems[name] = 'Enter the full date, or leave it blank.';
		else if (date > today) problems[name] = "The date can't be in the future.";
		return date ?? null;
	};
	const title = line('title');
	if (!title) problems.title = 'Add a title, such as “Nose injury”.';
	const description = (fields.description ?? '').replace(/\r\n?/g, '\n').trim() || null;
	if (description && [...description].length > 2000) problems.description = 'Keep the description to 2000 characters or fewer.';
	const seenByVet = fields.vet === 'yes' ? true : fields.vet === 'no' ? false : null;
	const contagious = fields.contagious ?? '';
	const issue: Issue = {
		title: title ?? '',
		startedOn: day('started'),
		bodyArea: line('bodyArea'),
		description,
		seenByVet,
		// The date is hidden unless the answer is yes.
		vetSeenOn: seenByVet ? day('vetSeen') : null,
		contagious: Object.hasOwn(contagiousAnswers, contagious) ? (contagious as Issue['contagious']) : null
	};
	if (Object.keys(problems).length > 0) throw new InputError(problems);
	return issue;
}

const columns = `i.title, i.started_on::text AS "startedOn", i.body_area AS "bodyArea", i.description,
	i.seen_by_vet AS "seenByVet", i.vet_seen_on::text AS "vetSeenOn", i.contagious`;
const values = (issue: Issue) => [
	issue.title,
	issue.startedOn,
	issue.bodyArea,
	issue.description,
	issue.seenByVet,
	issue.vetSeenOn,
	issue.contagious
];

interface SavedIssue extends Issue {
	id: string;
	status: IssueStatus;
	version: number;
	removed: boolean;
	recordedAt: Date;
	recordedBy: string;
}

async function findIssue(database: Pool | Transaction, animalId: string, issueId: string): Promise<SavedIssue> {
	const { rows } = await database.query(
		`SELECT i.id, i.status, i.version, i.removed_at IS NOT NULL AS removed, i.recorded_at AS "recordedAt", ${columns},
			(SELECT name FROM platform.person WHERE id = i.recorded_by) AS "recordedBy"
		 FROM foster_care.health_issue i WHERE i.id = $1 AND i.animal_id = $2`,
		[requireId(issueId), requireId(animalId)]
	);
	if (!rows[0]) throw new NotFoundError();
	return rows[0];
}

const only = ({ title, startedOn, bodyArea, description, seenByVet, vetSeenOn, contagious }: Issue): Issue => ({
	title,
	startedOn,
	bodyArea,
	description,
	seenByVet,
	vetSeenOn,
	contagious
});

// ---------------------------------------------------------------------------
// Saving

export async function requireCanChangeIssues({ database }: Pick<Resources, 'database'>, person: Person | null, animalId: string) {
	requirePermission(person, 'change issues', await findFostered(database, animalId));
}

/**
 * Adds an issue. The same form saved twice adds one. With photos, it also adds the first
 * check-in, which the photos then belong to.
 */
export async function addIssue(
	{ database, settings }: Store,
	person: Person | null,
	animalId: string,
	fields: IssueFields,
	{ now = new Date(), withPhotos = false } = {}
): Promise<{ id: string; updateId: string | null }> {
	requirePermission(person, 'change issues', await findFostered(database, animalId));
	const requestKey = requireId(fields.requestKey ?? '');
	const issue = readIssue(fields, dateIn(settings.organization.timeZone, now));
	return transaction(database, async (tx) => {
		// The same form sent twice at once waits here, then finds the first one.
		await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [requestKey]);
		const earlier = await tx.query(
			`SELECT i.id, i.animal_id AS "animalId", (SELECT u.id FROM foster_care.care_update u WHERE u.request_key = $1) AS "updateId"
			 FROM foster_care.health_issue i WHERE i.request_key = $1`,
			[requestKey]
		);
		if (earlier.rows[0]) {
			if (earlier.rows[0].animalId !== animalId) throw new NotFoundError();
			return { id: earlier.rows[0].id, updateId: earlier.rows[0].updateId };
		}
		const { rows } = await tx.query(
			`INSERT INTO foster_care.health_issue
				(animal_id, recorded_by, request_key, title, started_on, body_area, description, seen_by_vet, vet_seen_on, contagious)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
			[animalId, person.id, requestKey, ...values(issue)]
		);
		const id: string = rows[0].id;
		const actor = { kind: 'person', personId: person.id } as const;
		await recordChange(tx, { actor, entity: 'issue', entityId: id, action: 'added', after: { animalId, status: 'open', ...issue } });
		if (!withPhotos) return { id, updateId: null };

		const update = await tx.query(
			`INSERT INTO foster_care.care_update (animal_id, recorded_by, request_key, occurred_at) VALUES ($1, $2, $3, $4) RETURNING id`,
			[animalId, person.id, requestKey, now]
		);
		const updateId: string = update.rows[0].id;
		await recordChange(tx, {
			actor,
			entity: 'update',
			entityId: updateId,
			action: 'added',
			after: { animalId, occurredAt: now, note: null, entries: [] }
		});
		await changeLink(tx, person, animalId, id, updateId, true);
		return { id, updateId };
	});
}

/** Runs one change to an issue that nobody else can change at the same time. */
async function changeIssue(
	{ database }: Pick<Resources, 'database'>,
	person: Person | null,
	animalId: string,
	issueId: string,
	work: (tx: Transaction, person: Person, saved: SavedIssue) => Promise<void>
): Promise<void> {
	requirePermission(person, 'change issues', await findFostered(database, animalId));
	await transaction(database, async (tx) => {
		await tx.query(`SELECT FROM foster_care.health_issue WHERE id = $1 FOR UPDATE`, [requireId(issueId)]);
		const saved = await findIssue(tx, animalId, issueId);
		requirePermission(person, 'change issues', await findFostered(tx, animalId));
		await work(tx, person, saved);
	});
}

/** Saves an edited issue and keeps the earlier version in the change history. */
export async function editIssue(
	resources: Store,
	person: Person | null,
	animalId: string,
	issueId: string,
	fields: IssueFields,
	now = new Date()
): Promise<void> {
	await changeIssue(resources, person, animalId, issueId, async (tx, editor, saved) => {
		const issue = readIssue(fields, dateIn(resources.settings.organization.timeZone, now));
		if (saved.removed) throw new ChangedElsewhereError();
		const before = only(saved);
		const same = JSON.stringify(before) === JSON.stringify(issue);
		// The same form sent again after a lost connection is already saved.
		if (same) return;
		if (String(saved.version) !== fields.version) throw new ChangedElsewhereError();
		await tx.query(
			`UPDATE foster_care.health_issue SET title = $2, started_on = $3, body_area = $4, description = $5, seen_by_vet = $6,
				vet_seen_on = $7, contagious = $8, version = version + 1 WHERE id = $1`,
			[issueId, ...values(issue)]
		);
		await recordChange(tx, {
			actor: { kind: 'person', personId: editor.id },
			entity: 'issue',
			entityId: issueId,
			action: 'changed',
			before,
			after: issue
		});
	});
}

/** Only a person changes a status. Choosing the same one again changes nothing. */
export async function setIssueStatus(
	resources: Pick<Resources, 'database'>,
	person: Person | null,
	animalId: string,
	issueId: string,
	status: string
): Promise<void> {
	await changeIssue(resources, person, animalId, issueId, async (tx, editor, saved) => {
		if (!Object.hasOwn(issueStatuses, status)) throw new InputError({ status: 'Choose a status from the list.' });
		if (saved.removed) throw new ChangedElsewhereError();
		if (saved.status === status) return;
		await tx.query(`UPDATE foster_care.health_issue SET status = $2 WHERE id = $1`, [issueId, status]);
		await recordChange(tx, {
			actor: { kind: 'person', personId: editor.id },
			entity: 'issue',
			entityId: issueId,
			action: 'status changed',
			before: { status: saved.status },
			after: { status }
		});
	});
}

/** Hides an issue or brings it back. Its updates and photos stay in the animal's history. */
export async function removeOrRestoreIssue(
	resources: Pick<Resources, 'database'>,
	person: Person | null,
	animalId: string,
	issueId: string,
	change: 'remove' | 'restore'
): Promise<void> {
	await changeIssue(resources, person, animalId, issueId, async (tx, editor, saved) => {
		if (saved.removed === (change === 'remove')) return;
		await tx.query(
			change === 'remove'
				? `UPDATE foster_care.health_issue SET removed_at = now(), removed_by = $2 WHERE id = $1`
				: `UPDATE foster_care.health_issue SET removed_at = NULL, removed_by = NULL WHERE id = $1 AND $2::uuid IS NOT NULL`,
			[issueId, editor.id]
		);
		await recordChange(tx, {
			actor: { kind: 'person', personId: editor.id },
			entity: 'issue',
			entityId: issueId,
			action: change === 'remove' ? 'removed' : 'restored'
		});
	});
}

/** Links or unlinks updates that are already saved. Only the ones that were listed can change. */
export async function linkUpdates(
	resources: Pick<Resources, 'database'>,
	person: Person | null,
	animalId: string,
	issueId: string,
	listed: string[],
	chosen: string[]
): Promise<void> {
	await changeIssue(resources, person, animalId, issueId, async (tx, editor, saved) => {
		if (saved.removed) throw new ChangedElsewhereError();
		const ids = [...new Set(listed)].map(requireId).sort();
		const { rows } = await tx.query(
			`SELECT u.id FROM foster_care.care_update u WHERE u.id = ANY($1::uuid[]) AND u.animal_id = $2 AND ${visibleUpdate} ORDER BY u.id FOR UPDATE`,
			[ids, animalId]
		);
		// One that was removed or moved meanwhile is left alone, unless the person wanted it.
		const found = new Set(rows.map((row) => row.id));
		if (chosen.some((id) => !found.has(id))) throw new ChangedElsewhereError();
		for (const id of found) await changeLink(tx, editor, animalId, issueId, id, chosen.includes(id));
	});
}

// ---------------------------------------------------------------------------
// Lists

/** True for an update that has something in it. An update can be empty if its photos never arrived. */
const hasContents = `(u.note IS NOT NULL OR EXISTS (SELECT FROM foster_care.metric_entry m WHERE m.update_id = u.id)
	OR EXISTS (SELECT FROM foster_care.update_photo ph WHERE ph.update_id = u.id AND ph.removed_at IS NULL))`;

export interface IssueCard {
	id: string;
	title: string;
	status: IssueStatus;
	statusLabel: string;
	contagious: boolean;
	/** "Checked today", or "Added yesterday" if there is no check-in yet */
	checked: string;
}

export interface IssueList {
	animal: { id: string; name: string };
	/** Open first, then watching */
	open: IssueCard[];
	past: IssueCard[];
	/** Only for people who can restore them */
	removed: IssueCard[];
	canChange: boolean;
}

export async function getIssues({ database, settings }: Store, person: Person | null, animalId: string, now = new Date()): Promise<IssueList> {
	requirePermission(person, 'view records');
	const canChange = can(person, 'change issues', await findFostered(database, animalId));
	const { timeZone } = settings.organization;
	const animal = await database.query(`SELECT id, name FROM platform.animal WHERE id = $1`, [animalId]);
	const { rows } = await database.query(
		`SELECT i.id, i.title, i.status, i.contagious, i.recorded_at AS "recordedAt", i.removed_at IS NOT NULL AS removed,
			(SELECT max(u.occurred_at) FROM foster_care.issue_update l JOIN foster_care.care_update u ON u.id = l.update_id
			 WHERE l.issue_id = i.id AND ${visibleUpdate} AND ${hasContents}) AS checked
		 FROM foster_care.health_issue i WHERE i.animal_id = $1
		 ORDER BY i.status = 'watching', i.recorded_at DESC, i.id`,
		[animalId]
	);
	const card = (row: (typeof rows)[number]): IssueCard => ({
		id: row.id,
		title: row.title,
		status: row.status,
		statusLabel: issueStatuses[row.status as IssueStatus],
		contagious: row.contagious === 'yes',
		checked: `${row.checked ? 'Checked' : 'Added'} ${describeDayBriefly(row.checked ?? row.recordedAt, timeZone, now)}`
	});
	const kept = rows.filter((row) => !row.removed);
	return {
		animal: animal.rows[0],
		open: kept.filter((row) => row.status !== 'resolved').map(card),
		past: kept.filter((row) => row.status === 'resolved').map(card),
		removed: canChange ? rows.filter((row) => row.removed).map(card) : [],
		canChange
	};
}

// ---------------------------------------------------------------------------
// One issue

export interface CheckIn {
	id: string;
	when: string;
	lines: Line[];
	note: string | null;
	photos: number;
}

export interface IssuePage {
	id: string;
	animal: { id: string; name: string };
	title: string;
	status: IssueStatus;
	statusLabel: string;
	/** Every detail. Blank ones say "Not recorded". */
	details: { label: string; value: string | null }[];
	description: string | null;
	added: string;
	/** Oldest first, so healing can be compared */
	photos: DayOfPhotos[];
	/** A photo is still being prepared. */
	preparing: boolean;
	/** Check-ins and status changes, newest first */
	timeline: ({ kind: 'check-in'; checkIn: CheckIn } | { kind: 'status'; id: string; when: string; text: string })[];
	earlier: { id: string; changed: string; title: string; details: { label: string; value: string | null }[]; description: string | null }[];
	removed: boolean;
	canChange: boolean;
	statuses: { id: IssueStatus; label: string; current: boolean }[];
}

function describeIssue(issue: Issue) {
	const vet = issue.seenByVet === null ? null : issue.seenByVet ? (issue.vetSeenOn ? `Yes, ${describeDate(issue.vetSeenOn)}` : 'Yes') : 'No';
	return [
		{ label: 'Started', value: issue.startedOn && describeDate(issue.startedOn) },
		{ label: 'Body area', value: issue.bodyArea },
		{ label: 'Seen by a vet', value: vet },
		{ label: 'Contagious to other cats', value: issue.contagious && contagiousAnswers[issue.contagious] }
	];
}

/** A removed issue is found only by people who could restore it. */
export async function getIssuePage(
	{ database, settings }: Store,
	person: Person | null,
	animalId: string,
	issueId: string,
	now = new Date()
): Promise<IssuePage> {
	requirePermission(person, 'view records');
	const canChange = can(person, 'change issues', await findFostered(database, animalId));
	const issue = await findIssue(database, animalId, issueId);
	if (issue.removed && !canChange) throw new NotFoundError();
	const { timeZone } = settings.organization;
	const animal = await database.query(`SELECT id, name FROM platform.animal WHERE id = $1`, [animalId]);
	const updates = await database.query(
		`SELECT u.id, u.occurred_at AS "occurredAt", u.note, ${entriesOf} AS entries,
			(SELECT count(*) FROM foster_care.update_photo ph WHERE ph.update_id = u.id AND ph.removed_at IS NULL)::int AS photos
		 FROM foster_care.issue_update l JOIN foster_care.care_update u ON u.id = l.update_id
		 WHERE l.issue_id = $1 AND ${visibleUpdate} AND ${hasContents}`,
		[issueId]
	);
	const events = await database.query(
		`SELECT e.id::text, e.occurred_at AS "changedAt", e.action, e.before, e.after, p.name AS "changedBy"
		 FROM platform.change_event e JOIN platform.person p ON p.id = e.actor_person_id
		 WHERE e.entity = 'issue' AND e.entity_id = $1 AND e.action IN ('changed', 'status changed') ORDER BY e.id DESC`,
		[issueId]
	);
	const timeline: { at: Date; item: IssuePage['timeline'][number] }[] = [
		...updates.rows.map((row) => ({
			at: row.occurredAt as Date,
			item: {
				kind: 'check-in' as const,
				checkIn: {
					id: row.id,
					when: describeWhen(row.occurredAt, timeZone, now),
					lines: describeEntries(row.entries, settings),
					note: row.note,
					photos: row.photos
				}
			}
		})),
		...events.rows
			.filter((row) => row.action === 'status changed')
			.map((row) => ({
				at: row.changedAt as Date,
				item: {
					kind: 'status' as const,
					id: row.id,
					when: describeWhen(row.changedAt, timeZone, now),
					text: `Changed from ${issueStatuses[row.before.status as IssueStatus]} to ${issueStatuses[row.after.status as IssueStatus]} by ${row.changedBy}`
				}
			}))
	];
	const { days, preparing } = await photosOfIssue(database, issueId, timeZone, now);
	return {
		id: issue.id,
		animal: animal.rows[0],
		title: issue.title,
		status: issue.status,
		statusLabel: issueStatuses[issue.status],
		details: describeIssue(issue),
		description: issue.description,
		added: `Added ${describeDayBriefly(issue.recordedAt, timeZone, now)} by ${issue.recordedBy}`,
		photos: days,
		preparing,
		timeline: timeline.sort((one, other) => other.at.getTime() - one.at.getTime()).map(({ item }) => item),
		earlier: events.rows
			.filter((row) => row.action === 'changed')
			.map((row) => ({
				id: row.id,
				changed: `Changed by ${row.changedBy}, ${describeWhen(row.changedAt, timeZone, now)}`,
				title: row.before.title,
				details: describeIssue(row.before),
				description: row.before.description
			})),
		removed: issue.removed,
		canChange,
		statuses: (Object.keys(issueStatuses) as IssueStatus[]).map((id) => ({ id, label: issueStatuses[id], current: id === issue.status }))
	};
}

export async function getIssueForm(
	{ database }: Pick<Resources, 'database'>,
	person: Person | null,
	animalId: string,
	issueId: string
): Promise<IssueFields> {
	requirePermission(person, 'change issues', await findFostered(database, animalId));
	const issue = await findIssue(database, animalId, issueId);
	if (issue.removed) throw new NotFoundError();
	return {
		title: issue.title,
		started: issue.startedOn ?? '',
		bodyArea: issue.bodyArea ?? '',
		description: issue.description ?? '',
		vet: issue.seenByVet === null ? '' : issue.seenByVet ? 'yes' : 'no',
		vetSeen: issue.vetSeenOn ?? '',
		contagious: issue.contagious ?? '',
		version: String(issue.version)
	};
}

export interface LinkChoice {
	id: string;
	when: string;
	lines: Line[];
	note: string | null;
	photos: PhotoTile[];
	linked: boolean;
}

/** The animal's newest updates and photos, to link to an issue. Linked ones are always listed. */
export async function getLinkChoices(
	{ database, settings }: Store,
	person: Person | null,
	animalId: string,
	issueId: string,
	now = new Date()
): Promise<LinkChoice[]> {
	requirePermission(person, 'change issues', await findFostered(database, animalId));
	const issue = await findIssue(database, animalId, issueId);
	if (issue.removed) throw new NotFoundError();
	const { timeZone } = settings.organization;
	const { rows } = await database.query(
		`SELECT * FROM (
			SELECT u.id, u.occurred_at AS "occurredAt", u.note, ${entriesOf} AS entries,
				EXISTS (SELECT FROM foster_care.issue_update l WHERE l.update_id = u.id AND l.issue_id = $2) AS linked,
				row_number() OVER (ORDER BY u.occurred_at DESC, u.recorded_at DESC, u.id) AS place
			FROM foster_care.care_update u WHERE u.animal_id = $1 AND ${visibleUpdate} AND ${hasContents}
		 ) c WHERE c.place <= 100 OR c.linked ORDER BY c.place`,
		[animalId, issueId]
	);
	const photos = await photosOfUpdates(database, rows.map((row) => row.id), timeZone);
	return rows.map((row) => ({
		id: row.id,
		when: describeWhen(row.occurredAt, timeZone, now),
		lines: describeEntries(row.entries, settings),
		note: row.note,
		photos: photos.get(row.id) ?? [],
		linked: row.linked
	}));
}
