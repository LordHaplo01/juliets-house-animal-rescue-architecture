import type { Person } from '../platform/people.ts';

/**
 * What a person may do in Foster Care. Later build pieces add the remaining
 * rows of the permission table in the Solution Design.
 */
export type Action = 'view records' | 'add animal' | 'add intake' | 'choose foster' | 'change animal' | 'change photos' | 'change updates' | 'change issues';

/** The person who cares for the animal now, or who last did. */
export interface Fostered {
	fosterId: string | null;
}

export class NotAllowedError extends Error {
	override name = 'NotAllowedError';
	/** Who can do this, in words that are safe to show */
	readonly explanation: string;

	constructor(action?: Action) {
		super('This person may not do that.');
		this.explanation =
			action === 'choose foster'
				? 'Only an Administrator can choose who fosters an animal.'
				: action === 'add intake' || action === 'add animal'
					? 'Only fosters and Administrators can add animals.'
					: 'Only their foster, the Health Director, or an Administrator can change this.';
	}
}

export function can(person: Person | null, action: Action, animal?: Fostered): person is Person {
	if (!person) return false;
	const holds = (role: Person['roles'][number]) => person.roles.includes(role);
	switch (action) {
		case 'view records':
			// Everyone who is signed in can view, including someone without a role.
			return true;
		case 'add animal':
		case 'add intake':
			return holds('foster') || holds('administrator');
		case 'choose foster':
			// For a new animal, and later to assign one or move it to a different foster
			return holds('administrator');
		case 'change animal':
		case 'change photos':
		case 'change updates':
		case 'change issues':
			if (!animal) return false;
			return (holds('foster') && animal.fosterId === person.id) || holds('health_director') || holds('administrator');
		default:
			return false;
	}
}

/** Every service calls this first. Hiding a button is never the only control. */
export function requirePermission(person: Person | null, action: Action, animal?: Fostered): asserts person is Person {
	if (!can(person, action, animal)) throw new NotAllowedError(action);
}
