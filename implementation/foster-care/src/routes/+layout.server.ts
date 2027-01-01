import { application } from '#lib/server/platform/application.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => ({
	organization: application().settings.organization.name,
	person: locals.person && { name: locals.person.name, initial: ([...locals.person.name.trim()][0] ?? '').toLocaleUpperCase('en-US') }
});
