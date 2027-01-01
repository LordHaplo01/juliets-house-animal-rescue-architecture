import { expect, test } from 'vitest';
import { type Action, can, requirePermission, NotAllowedError } from '../../src/lib/server/foster-care/permissions.ts';
import { type Role, roles } from '../../src/lib/server/platform/people.ts';

const person = (held: Role[]) => ({ id: 'me', name: 'Test Person', roles: held });
const mine = { fosterId: 'me' };
const theirs = { fosterId: 'someone else' };
const actions: Action[] = ['view records', 'add animal', 'add intake', 'choose foster', 'change animal', 'change photos', 'change updates', 'change issues'];

/** The permission table in the Solution Design, for the actions that exist so far. */
test.each([
	['the animal’s foster', ['foster'], mine, ['view records', 'add animal', 'add intake', 'change animal', 'change photos', 'change updates', 'change issues']],
	['another foster', ['foster'], theirs, ['view records', 'add animal', 'add intake']],
	['the Health Director', ['health_director'], theirs, ['view records', 'change animal', 'change photos', 'change updates', 'change issues']],
	['an Administrator', ['administrator'], theirs, actions],
	['someone without a role', [], theirs, ['view records']],
	['an assigned person who is no longer a foster', [], mine, ['view records']],
	['someone with every role', [...roles], theirs, actions]
] as [string, Role[], typeof mine, Action[]][])('%s can do only what the design allows', (_, held, animal, allowed) => {
	expect(actions.filter((action) => can(person(held), action, animal))).toEqual(allowed);
});

test('someone who is not signed in can do nothing', () => {
	for (const action of actions) {
		expect(can(null, action, mine)).toBe(false);
		expect(() => requirePermission(null, action, mine)).toThrow(NotAllowedError);
	}
});

test('a change needs to know whose animal it is, and an unknown action is refused', () => {
	expect(can(person(['foster']), 'change animal')).toBe(false);
	expect(can(person(['foster']), 'change photos', { fosterId: null })).toBe(false);
	expect(can(person([...roles]), 'something new' as never, mine)).toBe(false);
});
