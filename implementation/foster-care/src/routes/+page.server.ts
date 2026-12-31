import { getHome } from '#lib/server/foster-care/home.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => ({ home: getHome(locals.person) });
