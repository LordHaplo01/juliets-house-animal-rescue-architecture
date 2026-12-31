import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { addAnimal, type AnimalFields } from '../../src/lib/server/foster-care/animals.ts';
import { addPhoto } from '../../src/lib/server/foster-care/photos.ts';
import { recordChange } from '../../src/lib/server/platform/change-history.ts';
import type { DatabaseConfiguration } from '../../src/lib/server/platform/configuration.ts';
import { openDatabase, transaction } from '../../src/lib/server/platform/database.ts';
import { DocumentStore } from '../../src/lib/server/platform/documents.ts';
import type { Person } from '../../src/lib/server/platform/people.ts';
import { PhotoPreparation } from '../../src/lib/server/platform/photo-preparation.ts';
import type { Settings } from '../../src/lib/server/platform/settings.ts';
import { type Coat, drawPicture, type Picture } from './made-up-pictures.ts';

const orange: Coat = { fur: '#e8a05c', light: '#fdf0dd', dark: '#c4763a', eyes: '#8fbf5a', pattern: 'tabby' };
const tuxedo: Coat = { fur: '#3a3438', light: '#fbf7f2', dark: '#241f22', eyes: '#e8c04a', pattern: 'tuxedo' };
const calico: Coat = { fur: '#fbf3e8', light: '#ffffff', dark: '#dd9350', eyes: '#7fb0c9', pattern: 'calico' };
const gray: Coat = { fur: '#8f9aa6', light: '#e9edf0', dark: '#66717d', eyes: '#e0a93c', pattern: 'plain' };

export interface MadeUpAnimal {
	coat: Coat;
	fields: AnimalFields;
	photos: (Omit<Picture, 'coat'> & { hoursAgo: number; caption?: string })[];
}

/** Four made-up cats, for tests and their screenshots only. */
export const madeUpAnimals: MadeUpAnimal[] = [
	{
		coat: gray,
		fields: { name: 'Juniper', species: 'cat', sex: 'female', markings: 'Gray, white chin', birth: 'estimated', ageAmount: '4', ageUnit: 'years', personalLine: 'Supervises everything from the windowsill' },
		photos: [
			{ pose: 'peeking', scene: 'blanket', tall: true, hoursAgo: 24 * 9, caption: 'Day one. Still deciding about us.' },
			{ pose: 'sitting', scene: 'window', hoursAgo: 24 * 4 }
		]
	},
	{
		coat: calico,
		fields: { name: 'Waffle', species: 'cat', sex: 'female', markings: 'Calico', birth: 'estimated', ageAmount: '9', ageUnit: 'weeks', litter: 'new', newLitter: 'The breakfast litter', personalLine: 'Loudest purr in the house' },
		photos: [
			{ pose: 'sleeping', scene: 'evening', hoursAgo: 24 * 3 + 2 },
			{ pose: 'portrait', scene: 'garden', tall: true, hoursAgo: 28 }
		]
	},
	{
		coat: tuxedo,
		fields: { name: 'Pickle', species: 'cat', sex: 'male', markings: 'Black and white', birth: 'estimated', ageAmount: '9', ageUnit: 'weeks', litter: 'same' },
		photos: [
			{ pose: 'sitting', scene: 'garden', tall: true, hoursAgo: 24 * 6 },
			{ pose: 'peeking', scene: 'evening', hoursAgo: 24 * 2 + 5, caption: 'Hide and seek champion' }
		]
	},
	{
		coat: orange,
		fields: { name: 'Biscuit', species: 'cat', sex: 'male', markings: 'Orange tabby', birth: 'estimated', ageAmount: '9', ageUnit: 'weeks', litter: 'same', personalLine: 'Falls asleep in the food bowl' },
		photos: [
			{ pose: 'sitting', scene: 'window', hoursAgo: 24 * 6 },
			{ pose: 'peeking', scene: 'blanket', hoursAgo: 24 * 2 + 1, caption: 'Found the laundry basket' },
			{ pose: 'sleeping', scene: 'blanket', hoursAgo: 26, caption: 'Asleep in ten seconds' },
			{ pose: 'portrait', scene: 'window', hoursAgo: 1 }
		]
	}
];

/** The same key every time, so an interrupted run can continue without adding anything twice. */
function key(text: string): string {
	const hex = createHash('sha256').update(`made-up ${text}`).digest('hex');
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

const marker = { entity: 'made-up animals', entityId: 'foster-care' };

/** Adds the made-up cats once. After that, nothing here changes them again. */
export async function addMadeUpAnimals(
	configuration: DatabaseConfiguration,
	photoDirectory: string,
	settings: Settings,
	personId: string,
	starting: () => void = () => {}
): Promise<void> {
	const database = openDatabase(configuration);
	try {
		if (await alreadyAdded(database)) return;
		starting();
		const documents = new DocumentStore(photoDirectory, settings.photos.maximumMegabytes * 1024 ** 2);
		const preparation = new PhotoPreparation(database, documents, settings.photos.maximumMegapixels);
		const resources = { database, documents, preparation, settings };
		const person: Person = { id: personId, name: '', roles: ['foster'] };
		const now = Date.now();
		for (const animal of madeUpAnimals) {
			let fields = animal.fields;
			if (fields.litter === 'same') {
				const { rows } = await database.query(`SELECT id FROM foster_care.litter WHERE name = 'The breakfast litter'`);
				fields = { ...fields, litter: rows[0].id };
			}
			const name = fields.name ?? '';
			const id = await addAnimal(resources, person, { ...fields, requestKey: key(name) });
			for (const [index, { hoursAgo, caption = '', ...picture }] of animal.photos.entries()) {
				const drawing = new Uint8Array(await drawPicture({ coat: animal.coat, ...picture }));
				const taken = localTime(new Date(now - hoursAgo * 3_600_000), settings.organization.timeZone);
				const photo = { file: new File([drawing], 'drawing'), caption, taken, requestKey: key(`${name} ${index}`) };
				await addPhoto(resources, person, id, photo);
				await preparation.wake();
			}
		}
		await transaction(database, (tx) => recordChange(tx, { actor: { kind: 'operator' }, ...marker, action: 'added' }));
	} finally {
		await database.end();
	}
}

async function alreadyAdded(database: Pool): Promise<boolean> {
	const { rowCount } = await database.query(`SELECT FROM platform.change_event WHERE entity = $1 AND entity_id = $2 LIMIT 1`, [
		marker.entity,
		marker.entityId
	]);
	return Boolean(rowCount);
}

const localTime = (moment: Date, timeZone: string) =>
	Temporal.Instant.fromEpochMilliseconds(moment.getTime()).toZonedDateTimeISO(timeZone).toPlainDateTime().toString({ smallestUnit: 'minute' });
