import type { Person } from '#lib/server/platform/people.ts';

declare global {
	namespace App {
		interface Locals {
			/** The signed-in person, found from the session. Never from request headers. */
			person: Person | null;
		}
		interface Error {
			/** Shown to the person so an operator can find the matching log line. */
			reference?: string;
		}
	}
}

export {};
