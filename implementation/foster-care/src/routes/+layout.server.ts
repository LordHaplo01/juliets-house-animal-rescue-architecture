import { application } from '#lib/server/platform/application.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = () => ({ organization: application().settings.organization.name });
