import { listIntakes } from '#lib/server/foster-care/intakes.ts';
import { application } from '#lib/server/platform/application.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => ({ intakes: await listIntakes(application(), locals.person) });
