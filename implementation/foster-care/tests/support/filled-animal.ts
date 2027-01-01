import { randomUUID } from 'node:crypto';
import { addAnimal } from '../../src/lib/server/foster-care/animals.ts';
import { addIssue } from '../../src/lib/server/foster-care/issues.ts';
import { addPhoto } from '../../src/lib/server/foster-care/photos.ts';
import { addUpdate } from '../../src/lib/server/foster-care/updates.ts';
import { DocumentStore } from '../../src/lib/server/platform/documents.ts';
import type { Person } from '../../src/lib/server/platform/people.ts';
import { PhotoPreparation } from '../../src/lib/server/platform/photo-preparation.ts';
import { loadSettings } from '../../src/lib/server/platform/settings.ts';
import type { TestApplication } from '../browser/application.ts';
import { madeUpAnimals } from './made-up-animals.ts';
import { drawPicture } from './made-up-pictures.ts';

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

/** A made-up cat with a littermate, four open issues, every metric, a full chart, and photos. Its newest results can be from an earlier day. */
export async function addFilledAnimal(app: TestApplication, personId: string, newestDaysAgo = 0): Promise<string> {
	const { SETTINGS_FILE = '', PHOTO_DIRECTORY = '' } = app.environment;
	const { settings } = loadSettings(SETTINGS_FILE);
	const documents = new DocumentStore(PHOTO_DIRECTORY, 25 * 1024 ** 2);
	const preparation = new PhotoPreparation(app.pool, documents, 64);
	const resources = { database: app.pool, documents, preparation, settings };
	const person: Person = { id: personId, name: '', roles: ['foster'] };
	const litter = `Litter ${randomUUID().slice(0, 8)}`;
	const identity = { species: 'cat', sex: 'female', markings: 'Gray, white chin', birth: 'estimated', ageAmount: '9', ageUnit: 'weeks' };
	const animal = await addAnimal(resources, person, {
		...identity, name: 'Juniper', personalLine: 'Supervises everything from the windowsill', litter: 'new', newLitter: litter, requestKey: randomUUID()
	});
	const { rows } = await app.pool.query(`SELECT litter_id AS id FROM foster_care.foster_profile WHERE animal_id = $1`, [animal]);
	await addAnimal(resources, person, { ...identity, name: 'Waffle', litter: rows[0].id, requestKey: randomUUID() });

	const issues: string[] = [];
	for (const title of ['Nose injury', 'Sneezing', 'Sore front paw', 'Patchy fur on the back']) {
		issues.push((await addIssue(resources, person, animal, { title, contagious: title === 'Sneezing' ? 'yes' : '', requestKey: randomUUID() })).id);
	}
	for (let day = 20; day > 0; day--) {
		const fields = { weightUnit: ['pounds'], pounds: ['2'], ounces: [String(12 - day / 2)], requestKey: [randomUUID()] };
		await addUpdate(resources, person, animal, { ...fields, ...(day % 5 === 0 && { issue: [issues[day % 4]!], note: ['Healing well, and the edges look clean.'] }) }, { now: daysAgo(day + newestDaysAgo) });
	}
	await addUpdate(resources, person, animal, {
		weightUnit: ['pounds'], pounds: ['2'], ounces: ['12'], temperatureUnit: ['fahrenheit'], temperature: ['101.5'],
		eating: ['ate_well'], stool: ['soft'], urine: ['usual'], eyes_nose: ['watery', 'sneezing'], energy: ['playful'],
		skin_coat: ['healthy'], ears: ['clean'], mouth_gums: ['pink'], belly: ['soft'], vomiting: ['none'], medication: ['Eye drops'],
		issue: [issues[0]!], requestKey: [randomUUID()]
	}, { now: daysAgo(newestDaysAgo) });
	const coat = madeUpAnimals[0]!.coat;
	for (const [index, pose] of (['portrait', 'sitting', 'sleeping', 'portrait', 'sitting'] as const).entries()) {
		const file = new File([new Uint8Array(await drawPicture({ coat, pose, scene: index % 2 ? 'evening' : 'garden' }))], 'drawing');
		await addPhoto(resources, person, animal, { file, caption: '', taken: '', requestKey: randomUUID() }, daysAgo(index * 2));
	}
	await preparation.wake();
	await preparation.stop();
	return animal;
}
