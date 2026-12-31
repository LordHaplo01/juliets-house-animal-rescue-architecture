import type { Pool } from 'pg';
import { afterAll, beforeAll, inject } from 'vitest';
import { openDatabase } from '../../src/lib/server/platform/database.ts';
import { createTestDatabase } from './temporary-cluster.ts';

/** Gives a test file its own database, used through the application account. */
export function useDatabase() {
	const context = {} as { pool: Pool; connections: Awaited<ReturnType<typeof createTestDatabase>> };
	beforeAll(async () => {
		context.connections = await createTestDatabase(inject('cluster'), { migrated: true });
		context.pool = openDatabase(context.connections.app);
	});
	afterAll(() => context.pool.end());
	return context;
}

export async function history(pool: Pool, entityId: string) {
	const { rows } = await pool.query(
		`SELECT actor_kind, actor_person_id, entity, action, before, after
		 FROM platform.change_event WHERE entity_id = $1 ORDER BY id`,
		[entityId]
	);
	return rows;
}
