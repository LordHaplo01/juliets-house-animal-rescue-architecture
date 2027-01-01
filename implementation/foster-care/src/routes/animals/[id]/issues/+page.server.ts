import { getIssues } from '#lib/server/foster-care/issues.ts';
import { application } from '#lib/server/platform/application.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => ({ issues: await getIssues(application(), locals.person, params.id) });
