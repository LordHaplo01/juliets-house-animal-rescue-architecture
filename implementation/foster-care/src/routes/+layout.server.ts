import { application } from '#lib/server/platform/application.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => ({
	organization: application().settings.organization.name,
	signedIn: locals.person !== null
});
