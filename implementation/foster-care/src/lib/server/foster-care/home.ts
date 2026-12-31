import type { Person } from '../platform/people.ts';
import { requirePermission } from './permissions.ts';

export interface Home {
	personName: string;
}

/** The home page. Animals are added in build piece 2. */
export function getHome(person: Person | null): Home {
	requirePermission(person, 'view records');
	return { personName: person.name };
}
