import { deserialize } from '$app/forms';

/** A photo chosen in a form, before and after it is sent. */
export interface ChosenPhoto {
	/** Stays the same when a photo is sent again, so it is never saved twice. */
	key: string;
	file: File;
	address: string;
	caption: string;
	state: 'chosen' | 'saving' | 'saved' | 'not saved';
	problem?: string;
}

/** Photos that are sent after the form itself is saved, each on its own, so one problem doesn't affect the rest. */
export class ChosenPhotos {
	list = $state<ChosenPhoto[]>([]);
	notice = $state('');
	saving = $state(false);

	choose(input: HTMLInputElement, maximumMegabytes: number): void {
		this.notice = '';
		for (const file of input.files ?? []) {
			if (this.list.length >= 20) this.notice = 'You can add 20 photos at a time.';
			else if (file.size > maximumMegabytes * 1024 ** 2) this.notice = `A photo larger than ${maximumMegabytes} MB was left out.`;
			else this.list.push({ key: crypto.randomUUID(), file, address: URL.createObjectURL(file), caption: '', state: 'chosen' });
		}
		// Cleared, so the same photo can be chosen again after it is taken off the list.
		input.value = '';
	}

	takeOff(photo: ChosenPhoto): void {
		URL.revokeObjectURL(photo.address);
		this.list = this.list.filter((other) => other !== photo);
	}

	/** Sends every photo that is not saved yet to a saved update. True if all of them are saved. */
	async send(update: string): Promise<boolean> {
		this.saving = true;
		for (const photo of this.list.filter((item) => item.state !== 'saved')) await this.#sendOne(photo, update);
		this.saving = false;
		return this.list.every((photo) => photo.state === 'saved');
	}

	async #sendOne(photo: ChosenPhoto, update: string): Promise<void> {
		photo.state = 'saving';
		photo.problem = undefined;
		const body = new FormData();
		body.set('requestKey', photo.key);
		body.set('caption', photo.caption);
		body.set('photo', photo.file, 'photo');
		let status: number | undefined;
		try {
			const response = await fetch(`${update}?/photo`, {
				method: 'POST',
				headers: { accept: 'application/json', 'x-sveltekit-action': 'true' },
				body
			});
			status = response.status;
			// 400 and 429 come with an explanation from the application.
			if (response.ok || status === 400 || status === 429) {
				const answer = deserialize<undefined, { message: string }>(await response.text());
				if (answer.type !== 'failure') return void (photo.state = 'saved');
				photo.problem = answer.data?.message;
			}
		} catch {
			// No connection, or it was lost partway. Sending again is safe.
		}
		photo.state = 'not saved';
		photo.problem ??= status === 401 ? "Not saved, because you're signed out. Sign in in another tab, then try again." : 'Not saved. Check your connection, then try again.';
	}

	release(): void {
		for (const photo of this.list) URL.revokeObjectURL(photo.address);
	}
}
