/** Helpers for choosing photos in the browser. Nothing here is sent anywhere. */

/** JPEG is first and HEIC is left out, so an iPhone converts its photos to JPEG. */
export const acceptedPhotos = 'image/jpeg,image/png,image/webp';

/**
 * Makes a smaller, upright copy of a chosen photo to show and adjust before it is sent.
 * Without dimensions, this browser can't show the photo, so it can't be adjusted yet.
 */
export async function previewPhoto(file: File): Promise<{ address: string; width: number; height: number }> {
	const address = URL.createObjectURL(file);
	try {
		const image = new Image();
		image.src = address;
		await image.decode();
		const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
		canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
		canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
		const copy = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.85));
		if (!copy) throw new Error('No copy');
		URL.revokeObjectURL(address);
		return { address: URL.createObjectURL(copy), width: canvas.width, height: canvas.height };
	} catch {
		return { address, width: 0, height: 0 };
	}
}

/** The current time as a date and time field writes it, in the organization's time zone. */
export function localNow(timeZone: string, now = new Date()): string {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit'
	}).formatToParts(now);
	const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
	return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}

/** Suggests when a photo was taken: the date inside it, if there is a believable one, or now. */
export async function suggestTaken(file: File, timeZone: string): Promise<string> {
	const now = localNow(timeZone);
	const start = await file.slice(0, 256 * 1024).arrayBuffer().catch(() => new ArrayBuffer(0));
	const taken = readDateTaken(start);
	return taken && taken >= '1990' && taken <= now ? taken : now;
}

/**
 * Finds the date a JPEG was taken. Only this one value is read. A location in the
 * photo is never looked at.
 */
export function readDateTaken(buffer: ArrayBuffer): string | undefined {
	const view = new DataView(buffer);
	try {
		if (view.getUint16(0) !== 0xffd8) return undefined;
		let at = 2;
		while (view.getUint8(at) === 0xff) {
			const length = view.getUint16(at + 2);
			// "Exif" and two zeros, inside an APP1 section
			if (view.getUint8(at + 1) === 0xe1 && view.getUint32(at + 4) === 0x45786966) return readTiff(view, at + 10);
			at += 2 + length;
		}
	} catch {
		// The photo ended early or is damaged. The date is only a suggestion.
	}
	return undefined;
}

function readTiff(view: DataView, base: number): string | undefined {
	const little = view.getUint16(base) === 0x4949;
	const find = (directory: number, wanted: number) => {
		const count = view.getUint16(directory, little);
		for (let index = 0; index < count; index++) {
			const entry = directory + 2 + index * 12;
			if (view.getUint16(entry, little) === wanted) return base + view.getUint32(entry + 8, little);
		}
		return undefined;
	};
	const details = find(base + view.getUint32(base + 4, little), 0x8769);
	const date = details && find(details, 0x9003);
	if (!date) return undefined;
	const text = String.fromCharCode(...new Uint8Array(view.buffer, date, 19));
	const match = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/.exec(text);
	return match ? `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}` : undefined;
}

/** What went wrong when a form could not be saved, in words that say what to do. */
export function explainNotSaved(status: number | undefined): { text: string; signIn: boolean } {
	if (status === 401) return { text: "Not saved, because you're signed out. Your entries are still here.", signIn: true };
	if (status === 403) return { text: 'Not saved. Only their foster, the Health Director, or an Administrator can change this.', signIn: false };
	if (status === 413) return { text: 'Not saved. That photo is too large.', signIn: false };
	return { text: 'Not saved. Your entries are still here. Check your connection, then try again.', signIn: false };
}
