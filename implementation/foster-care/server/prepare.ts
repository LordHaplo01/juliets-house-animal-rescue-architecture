import { randomBytes } from 'node:crypto';
import { chmodSync, chownSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The first step on the server. It makes the private folders and any password that is
 * missing. It is the only step that runs as root, and it never changes a password,
 * settings, or data that exists. Run it as often as you like.
 */
const root = process.env.DATA_DIRECTORY ?? '/data';
const [user, group] = [Number(process.env.PUID ?? 99), Number(process.env.PGID ?? 100)];
const path = (name: string) => join(root, name);

function own(name: string, mode: number): void {
	chmodSync(path(name), mode);
	chownSync(path(name), user, group);
}

for (const folder of ['database', 'photos', 'settings', 'backups', 'restore-check', 'tools', 'secrets', 'secrets/admin', 'secrets/migration', 'secrets/app', 'secrets/backup']) {
	mkdirSync(path(folder), { recursive: true });
	own(folder, 0o700);
}
// The operator copies the record from their computer into this one.
mkdirSync(path('move'), { recursive: true });
own('move', 0o770);

const created: string[] = [];
for (const account of ['admin', 'migration', 'app', 'backup']) {
	const file = `secrets/${account}/password`;
	if (!existsSync(path(file)) || readFileSync(path(file), 'utf8').trim() === '') {
		// The other passwords are set again at each start, using this one.
		if (account === 'admin' && existsSync(path('database/18/docker/PG_VERSION'))) {
			console.error('The database exists, but its password in secrets/admin is missing. Restore that file from a backup.');
			process.exit(1);
		}
		writeFileSync(path(file), randomBytes(32).toString('base64url'), { mode: 0o600 });
		created.push(account);
	}
	own(file, 0o600);
}

const clientSecret = process.env.OIDC_CLIENT_SECRET?.trim();
if (!clientSecret) {
	console.error('OIDC_CLIENT_SECRET is blank. It must have the same value as in the sign-in service.');
	process.exit(1);
}
writeFileSync(path('secrets/app/client-secret'), clientSecret, { mode: 0o600 });
own('secrets/app/client-secret', 0o600);

// The backup runs in the official PostgreSQL image, so its programs are placed beside the data.
for (const tool of ['backup.sh', 'check-restore.sh', 'contents.sql', 'photos.sql']) {
	// Replaced, not written over, because the backup may be reading the earlier one.
	copyFileSync(join(import.meta.dirname, tool), path(`tools/${tool}.new`));
	own(`tools/${tool}.new`, 0o600);
	renameSync(path(`tools/${tool}.new`), path(`tools/${tool}`));
}
console.log(created.length ? `Created passwords for: ${created.join(', ')}.` : 'The private folders are ready.');
