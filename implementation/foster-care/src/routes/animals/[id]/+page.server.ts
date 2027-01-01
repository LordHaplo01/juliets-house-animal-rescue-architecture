import { getAnimalPage } from '#lib/server/foster-care/animals.ts';
import { describeRefusal } from '#lib/server/foster-care/photos.ts';
import { getIssues } from '#lib/server/foster-care/issues.ts';
import { getCareRecord, historyFilters, type HistoryFilter } from '#lib/server/foster-care/updates.ts';
import { getWeightHistory } from '#lib/server/foster-care/weights.ts';
import { application } from '#lib/server/platform/application.ts';
import { FileRefusedError } from '#lib/server/platform/documents.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const app = application();
	const show = url.searchParams.get('show') ?? '';
	const filter = Object.hasOwn(historyFilters, show) ? (show as HistoryFilter) : 'all';
	return {
		care: await getCareRecord(app, locals.person, params.id, { filter, whole: url.searchParams.has('whole') }),
		weights: await getWeightHistory(app, locals.person, params.id, { all: url.searchParams.get('weights') === 'all' }),
		issues: await getIssues(app, locals.person, params.id),
		filters: Object.entries(historyFilters) as [HistoryFilter, string][],
		animal: await getAnimalPage(app, locals.person, params.id),
		photoProblem: explain(url.searchParams.get('photo'), app.settings.photos.maximumMegabytes)
	};
};

/** After adding an animal whose photo could not be saved. Only known values are shown. */
function explain(outcome: string | null, maximumMegabytes: number): string | undefined {
	switch (outcome) {
		case 'too large':
		case 'wrong type':
		case 'empty':
		case 'storage full':
			return describeRefusal(new FileRefusedError(outcome), maximumMegabytes);
		case 'date':
			return "The photo wasn't saved, because its date needs checking. Add it again.";
		case 'not saved':
			return "The photo wasn't saved. Please add it again.";
		default:
			return undefined;
	}
}
