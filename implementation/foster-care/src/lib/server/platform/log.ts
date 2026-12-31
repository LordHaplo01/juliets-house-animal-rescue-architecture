import { randomBytes } from 'node:crypto';

type Detail = string | number | boolean | undefined;

/**
 * Writes one line of JSON. Pass identifiers and outcomes only: never names,
 * notes, contact details, tokens, addresses, or error messages.
 */
export function log(level: 'info' | 'warn' | 'error', event: string, details: Record<string, Detail> = {}): void {
	const line = JSON.stringify({ time: new Date().toISOString(), level, event, ...details });
	if (level === 'info') console.log(line);
	else console.error(line);
}

/**
 * Describes an error without its message, because messages from libraries and
 * the database can contain the values that caused them.
 */
export function describeError(error: unknown): Record<string, Detail> {
	if (!(error instanceof Error)) return { errorType: typeof error };
	const code = 'code' in error && typeof error.code === 'string' ? error.code : undefined;
	const at = error.stack
		?.split('\n')
		.filter((line) => /^\s+at /.test(line))
		.slice(0, 5)
		.map((line) => line.trim())
		.join(' | ');
	return { errorType: error.name, errorCode: code, at };
}

// No 0, 1, I, L, O, or U, so a code is easy to read aloud and copy.
const alphabet = '23456789ABCDEFGHJKMNPQRSTVWXYZ';

/** A short code such as "K7QM-4RTX" that a person can read to an operator. */
export function referenceCode(): string {
	let code = '';
	while (code.length < 8) {
		for (const byte of randomBytes(16)) {
			// Skip values that would make some letters more likely than others.
			if (byte < 240 && code.length < 8) code += alphabet[byte % alphabet.length];
		}
	}
	return `${code.slice(0, 4)}-${code.slice(4)}`;
}
