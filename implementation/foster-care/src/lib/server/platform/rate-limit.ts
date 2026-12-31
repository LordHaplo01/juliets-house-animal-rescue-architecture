/** Limits how often one address can do something. Counts are kept in memory only. */
export class RateLimit {
	readonly #limit: number;
	readonly #windowMs: number;
	readonly #counts = new Map<string, { count: number; resetsAt: number }>();

	constructor(limit: number, windowMs: number) {
		this.#limit = limit;
		this.#windowMs = windowMs;
	}

	allows(key: string, now = Date.now()): boolean {
		const entry = this.#counts.get(key);
		if (entry && entry.resetsAt > now) {
			entry.count += 1;
			return entry.count <= this.#limit;
		}
		if (this.#counts.size >= 10_000) {
			for (const [other, { resetsAt }] of this.#counts) if (resetsAt <= now) this.#counts.delete(other);
		}
		this.#counts.set(key, { count: 1, resetsAt: now + this.#windowMs });
		return true;
	}
}
