import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Client } from 'pg';
import { afterAll, beforeAll } from 'vitest';
import { withClient } from '../../scripts/postgres.ts';
import { addAnimal, type AnimalFields } from '../../src/lib/server/foster-care/animals.ts';
import { DocumentStore } from '../../src/lib/server/platform/documents.ts';
import { addPerson, giveRole, type Person, type Role } from '../../src/lib/server/platform/people.ts';
import { PhotoPreparation } from '../../src/lib/server/platform/photo-preparation.ts';
import { parseSettings } from '../../src/lib/server/platform/settings.ts';
import { useDatabase } from './database.ts';

export const settings = parseSettings(
	'organization: { name: Test Rescue, timeZone: America/New_York }\nsessions: { idleDays: 14, maximumDays: 90 }\nphotos: { maximumMegabytes: 1, maximumMegapixels: 4 }'
);

/** Gives a test file its own database and photo storage. */
export function useFosterCare() {
	const db = useDatabase();
	const directory = mkdtempSync(join(tmpdir(), 'foster-care-photos-'));
	const context = {} as {
		database: typeof db.pool;
		documents: DocumentStore;
		preparation: PhotoPreparation;
		settings: typeof settings;
	};
	beforeAll(() => {
		context.database = db.pool;
		context.documents = new DocumentStore(directory, 1024 ** 2);
		context.preparation = new PhotoPreparation(db.pool, context.documents, 4);
		context.settings = settings;
	});
	afterAll(async () => {
		await context.preparation.stop();
		rmSync(directory, { recursive: true, force: true, maxRetries: 10 });
	});
	return {
		resources: context,
		directory,
		files: (folder: string) => readdirSync(join(directory, folder)),
		/** Runs work with the migration account. */
		owner: <T>(work: (client: Client) => Promise<T>) => withClient(db.connections.migration, work),
		/** Prepares something the application account is not allowed to do. */
		asOwner: (sql: string, values: unknown[]) => withClient(db.connections.migration, (client) => client.query(sql, values)),
		async person(...roles: Role[]): Promise<Person> {
			const operator = { kind: 'operator' } as const;
			const name = `Person ${randomUUID()}`;
			const id = await addPerson(db.pool, { name }, operator);
			for (const role of roles) await giveRole(db.pool, id, role, operator);
			return { id, name, roles };
		},
		animal: (person: Person, fields: AnimalFields = {}) =>
			addAnimal(context, person, { name: 'Test Kitten', requestKey: randomUUID(), foster: person.id, ...fields })
	};
}
