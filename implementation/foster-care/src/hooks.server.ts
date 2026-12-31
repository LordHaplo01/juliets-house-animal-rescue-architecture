import { error, redirect } from '@sveltejs/kit';
import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
import { dev } from '$app/env';
import * as environment from '$app/env/private';
import { metricsFor } from '#lib/server/foster-care/metrics.ts';
import { NotAllowedError } from '#lib/server/foster-care/permissions.ts';
import { NotFoundError } from '#lib/server/foster-care/problems.ts';
import { application, startApplication, stopApplication } from '#lib/server/platform/application.ts';
import { ConfigurationError } from '#lib/server/platform/configuration.ts';
import { isDatabaseUnavailable } from '#lib/server/platform/database.ts';
import { describeError, log, referenceCode } from '#lib/server/platform/log.ts';
import { findSession } from '#lib/server/platform/sessions.ts';
import { sessionCookie } from '#lib/server/web/cookies.ts';

export const init: ServerInit = async () => {
	try {
		await startApplication({ ...environment }, { checkBodySize: !dev });
		// Refuses to start if, for example, an urgent choice has nobody to call.
		metricsFor(application().settings);
	} catch (problem) {
		if (problem instanceof ConfigurationError) {
			for (const description of problem.problems) log('error', 'configuration_problem', { description });
		}
		throw problem;
	}
	process.once('sveltekit:shutdown', stopApplication);
};

// Everything else needs a session, so a new page is private unless it is added here.
const publicRoutes = new Set(['/health', '/sign-in', '/sign-in/start', '/sign-in/callback', '/sign-in/not-linked']);

const photoRoute = '/photos/[photo]/[size]';

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.person = null;

	if (!publicRoutes.has(event.route.id ?? '')) {
		event.locals.person = await findPerson(event.cookies.get(sessionCookie.name));
		if (!event.locals.person) {
			if (event.request.method !== 'GET' && event.request.method !== 'HEAD') error(401, 'Sign in to continue.');
			const returnTo = event.url.pathname + event.url.search;
			redirect(303, returnTo === '/' ? '/sign-in' : `/sign-in?returnTo=${encodeURIComponent(returnTo)}`);
		}
	}

	const response = await resolve(event);
	// Photos set their own rule, which lets the browser keep a copy but ask before each use.
	if (event.route.id !== photoRoute) response.headers.set('Cache-Control', 'private, no-store');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'same-origin');
	response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
	response.headers.set('Permissions-Policy', 'camera=(), geolocation=(), microphone=()');
	return response;
};

async function findPerson(token: string | undefined) {
	if (!token) return null;
	const { database, settings, recordSettings } = application();
	try {
		await recordSettings();
		return await findSession(database, token, settings.sessions);
	} catch (problem) {
		if (!isDatabaseUnavailable(problem)) throw problem;
		log('error', 'database_unavailable', describeError(problem));
		error(503, "Foster Care isn't available right now.");
	}
}

export const handleError: HandleServerError = ({ kind, error: problem, event }) => {
	if (kind === 'app') return problem;
	const reference = referenceCode();
	if (problem instanceof NotFoundError) return { status: 404, message: 'Not found' };
	if (problem instanceof NotAllowedError) {
		log('warn', 'not_allowed', { reference, route: event.route.id ?? undefined, personId: event.locals.person?.id });
		return { status: 403, message: 'Only their foster, the Health Director, or an Administrator can change this.', reference };
	}
	if (problem instanceof Error && 'status' in problem && problem.status === 413) {
		return { status: 413, message: "That photo is too large, so nothing was saved. Go back and choose a smaller one.", reference };
	}
	if (kind === 'unknown') {
		if (isDatabaseUnavailable(problem)) {
			log('error', 'database_unavailable', { reference, ...describeError(problem) });
			return { status: 503, message: "Foster Care isn't available right now.", reference };
		}
		log('error', 'unexpected_error', { reference, route: event.route.id ?? undefined, ...describeError(problem) });
		return { message: 'Something went wrong.', reference };
	}
	return { reference };
};
