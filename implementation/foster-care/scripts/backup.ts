import { copyFileSync, cpSync, existsSync, linkSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

const name = /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}$/;

/** Finished copies, oldest first. */
const finished = (folder: string) => (existsSync(folder) ? readdirSync(folder).filter((item) => name.test(item)).sort() : []);

/**
 * Saves a dated copy of the database and photos. PostgreSQL must be stopped, because
 * its files can't be copied safely while it runs. Older copies are removed only after
 * the new one is complete. Returns the new copy's folder.
 */
export function saveCopy(from: { database: string; photos: string }, folder: string, keep = 10, now = new Date()): string {
	const pad = (value: number) => String(value).padStart(2, '0');
	const date = [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join('-');
	const dated = `${date}_${[now.getHours(), now.getMinutes(), now.getSeconds()].map(pad).join('-')}`;
	const target = join(folder, dated);
	const unfinished = `${target}.unfinished`;
	const previous = finished(folder).at(-1);
	rmSync(unfinished, { recursive: true, force: true });
	mkdirSync(unfinished, { recursive: true });
	cpSync(from.database, join(unfinished, 'database'), {
		recursive: true,
		filter: (file) => basename(file) !== 'postmaster.pid'
	});
	if (existsSync(from.photos)) {
		copyPhotos(from.photos, join(unfinished, 'photos'), previous && join(folder, previous, 'photos'));
	}
	renameSync(unfinished, target);
	for (const old of finished(folder).slice(0, -keep)) rmSync(join(folder, old), { recursive: true, force: true });
	return target;
}

/**
 * A photo file never changes once it is saved. One that is already in the previous
 * copy is linked to it, so ten copies don't take ten times the space. Removing an
 * older copy doesn't affect the others. The live photos are never linked.
 */
function copyPhotos(from: string, to: string, previous: string | undefined): void {
	mkdirSync(to, { recursive: true });
	for (const item of readdirSync(from, { withFileTypes: true })) {
		const [source, target] = [join(from, item.name), join(to, item.name)];
		const earlier = previous && join(previous, item.name);
		if (item.isDirectory()) {
			copyPhotos(source, target, earlier);
			continue;
		}
		if (earlier && existsSync(earlier) && statSync(earlier).size === statSync(source).size) {
			try {
				linkSync(earlier, target);
				continue;
			} catch {
				// Some disks have no links. A full copy works everywhere.
			}
		}
		copyFileSync(source, target);
	}
}
