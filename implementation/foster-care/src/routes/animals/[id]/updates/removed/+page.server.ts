import { getRemovedUpdates } from '#lib/server/foster-care/updates.ts';
import { application } from '#lib/server/platform/application.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) => getRemovedUpdates(application(), locals.person, params.id);
