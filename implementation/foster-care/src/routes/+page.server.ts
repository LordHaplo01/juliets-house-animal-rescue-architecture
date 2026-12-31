import { getHome } from '#lib/server/foster-care/home.ts';
import { application } from '#lib/server/platform/application.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => ({ home: await getHome(application(), locals.person) });
