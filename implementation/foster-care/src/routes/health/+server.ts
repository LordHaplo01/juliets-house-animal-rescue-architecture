import { application } from '#lib/server/platform/application.ts';
import { describeError, log } from '#lib/server/platform/log.ts';
import type { RequestHandler } from './$types';

/** A basic check for operators. It reveals nothing except whether the application works. */
export const GET: RequestHandler = async () => {
	try {
		await application().database.query('SELECT 1');
		return Response.json({ status: 'ok' });
	} catch (problem) {
		log('error', 'health_check_failed', describeError(problem));
		return Response.json({ status: 'unavailable' }, { status: 503 });
	}
};
