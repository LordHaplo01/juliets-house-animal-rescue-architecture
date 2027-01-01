import { error, json } from '@sveltejs/kit';
import { draftIntake, NoDraftError } from '#lib/server/foster-care/intake-assistant.ts';
import { InputError } from '#lib/server/foster-care/problems.ts';
import { application } from '#lib/server/platform/application.ts';
import type { RequestHandler } from './$types';

/** Far more than a full description and a full form */
const largest = 512 * 1024;

/** The browser asks for a draft here, and never at the workflow itself. Nothing is saved. */
export const POST: RequestHandler = async ({ locals, request }) => {
	// A form on another website can't send this type.
	if (!request.headers.get('content-type')?.startsWith('application/json')) error(415, 'Send JSON.');
	if (!(Number(request.headers.get('content-length')) <= largest)) error(413, 'Too long.');
	const wanted: unknown = await request.json().catch(() => undefined);
	try {
		return json({ draft: await draftIntake(application(), locals.person, wanted) });
	} catch (problem) {
		if (problem instanceof InputError) return json({ message: problem.problems.message }, { status: 400 });
		if (problem instanceof NoDraftError) return json({ reason: problem.reason }, { status: problem.reason === 'limited' ? 429 : 502 });
		throw problem;
	}
};
