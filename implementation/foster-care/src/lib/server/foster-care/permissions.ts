import type { Person } from '../platform/people.ts';

/**
 * What a person may do in Foster Care. Later build pieces add the remaining
 * rows of the permission table in the Solution Design.
 */
export type Action = 'view records';

export class NotAllowedError extends Error {
	override name = 'NotAllowedError';
}

export function can(person: Person | null, action: Action): person is Person {
	switch (action) {
		case 'view records':
			// Everyone who is signed in can view, including someone without a role.
			return person !== null;
		default:
			return false;
	}
}

/** Every service calls this first. Hiding a button is never the only control. */
export function requirePermission(person: Person | null, action: Action): asserts person is Person {
	if (!can(person, action)) throw new NotAllowedError();
}
