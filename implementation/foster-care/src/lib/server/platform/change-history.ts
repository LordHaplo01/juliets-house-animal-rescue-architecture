import type { Transaction } from './database.ts';

export type Actor = { kind: 'person'; personId: string } | { kind: 'operator' } | { kind: 'system' };

export interface Change {
	actor: Actor;
	entity: string;
	entityId: string;
	action: string;
	before?: unknown;
	after?: unknown;
}

/**
 * Adds to the change history. It needs a transaction, so a change and its
 * history are saved together or not at all.
 */
export async function recordChange(tx: Transaction, change: Change): Promise<void> {
	await tx.query(
		`INSERT INTO platform.change_event
			(actor_kind, actor_person_id, entity, entity_id, action, before, after)
		 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		[
			change.actor.kind,
			change.actor.kind === 'person' ? change.actor.personId : null,
			change.entity,
			change.entityId,
			change.action,
			toJson(change.before),
			toJson(change.after)
		]
	);
}

function toJson(value: unknown): string | null {
	return value === undefined || value === null ? null : JSON.stringify(value);
}
