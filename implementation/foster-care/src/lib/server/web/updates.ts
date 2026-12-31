import { fail } from '@sveltejs/kit';
import { type Contact, metricsFor } from '../foster-care/metrics.ts';
import { addPhoto, describeRefusal } from '../foster-care/photos.ts';
import { ChangedElsewhereError, InputError } from '../foster-care/problems.ts';
import { QuestionError, type UpdateFields } from '../foster-care/updates.ts';
import type { Application } from '../platform/application.ts';
import { FileRefusedError } from '../platform/documents.ts';
import { describeError, log } from '../platform/log.ts';
import type { Person } from '../platform/people.ts';
import type { Settings } from '../platform/settings.ts';
import { chosenFile, text } from './forms.ts';

/** Whom to call about what was chosen. It is sent back even when nothing was saved. */
function contactsFor(settings: Settings, fields: UpdateFields): Contact[] {
	const contacts = metricsFor(settings).flatMap((metric) =>
		metric.choices.filter((choice) => fields[metric.id]?.includes(choice.id)).flatMap((choice) => choice.contact ?? [])
	);
	return [...new Set(contacts)];
}

/** What the form shows when an update was not saved. Anything unexpected is thrown again. */
export function explainUpdateNotSaved(problem: unknown, settings: Settings, fields: UpdateFields) {
	const contacts = contactsFor(settings, fields);
	if (problem instanceof InputError) return fail(400, { problems: problem.problems, fields, contacts });
	if (problem instanceof QuestionError) {
		return fail(400, { questions: problem.questions, confirmation: problem.confirmation, fields, contacts });
	}
	if (problem instanceof ChangedElsewhereError) {
		return fail(409, { message: 'Not saved. Someone else changed this. Copy anything you need, then reload.', fields, contacts });
	}
	throw problem;
}

/** Without scripts, one photo arrives with the form. The update is already saved, so a problem is explained on its page. */
export async function addPhotoFromForm(app: Application, person: Person | null, animalId: string, updateId: string, form: FormData): Promise<string> {
	const file = chosenFile(form, 'photo');
	if (!file) return '';
	try {
		await addPhoto(app, person, animalId, { file, caption: '', taken: '', requestKey: text(form, 'photoKey'), updateId });
		return '';
	} catch (problem) {
		if (problem instanceof FileRefusedError) return problem.reason;
		log('error', 'photo_not_saved', describeError(problem));
		return 'not saved';
	}
}

/** Only known values are shown. */
export function explainPhotoOutcome(outcome: string | null, maximumMegabytes: number): string | undefined {
	switch (outcome) {
		case 'too large':
		case 'wrong type':
		case 'empty':
		case 'storage full':
			return describeRefusal(new FileRefusedError(outcome), maximumMegabytes);
		case 'not saved':
			return "The photo wasn't saved. Please add it again.";
		default:
			return undefined;
	}
}
