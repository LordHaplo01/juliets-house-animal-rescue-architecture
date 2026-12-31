import { readPhoto } from '#lib/server/foster-care/photos.ts';
import { application } from '#lib/server/platform/application.ts';
import type { RequestHandler } from './$types';

/** Photos are private. The browser may keep a copy but asks here before each use, so signing out ends access. */
export const GET: RequestHandler = async ({ locals, params, request }) => {
	const { checksum, read } = await readPhoto(application(), locals.person, params.photo, params.size);
	const etag = `"${checksum}"`;
	const headers = {
		'Cache-Control': 'private, no-cache',
		ETag: etag,
		'Cross-Origin-Resource-Policy': 'same-origin',
		'Content-Security-Policy': "default-src 'none'"
	};
	if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
	return new Response(new Uint8Array(await read()), { headers: { ...headers, 'Content-Type': 'image/webp' } });
};
