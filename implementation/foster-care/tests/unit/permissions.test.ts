import { expect, test } from 'vitest';
import { getHome } from '../../src/lib/server/foster-care/home.ts';
import { can, NotAllowedError } from '../../src/lib/server/foster-care/permissions.ts';
import { type Role, roles } from '../../src/lib/server/platform/people.ts';

const person = (held: Role[]) => ({ id: 'id', name: 'Test Person', roles: held });

test('everyone who is signed in can view, with any role or none', () => {
	for (const held of [[], ...roles.map((role) => [role]), [...roles]]) {
		expect(can(person(held), 'view records')).toBe(true);
		expect(getHome(person(held))).toEqual({ personName: 'Test Person' });
	}
});

test('someone who is not signed in can do nothing', () => {
	expect(can(null, 'view records')).toBe(false);
	expect(() => getHome(null)).toThrow(NotAllowedError);
});

test('an action that is not listed is refused', () => {
	expect(can(person([...roles]), 'something new' as never)).toBe(false);
});
