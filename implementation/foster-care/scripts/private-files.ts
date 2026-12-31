import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { privateDirectory } from './environment.ts';

const files: Record<string, string> = {
	'local.env': `# Private values for running Foster Care on this computer. Keep this file out of Git.
#
# OIDC_ISSUER: the issuer of the Authentik provider for local development. By
# default it is https://<Authentik address>/application/o/<application slug>/
# Include the final slash.
OIDC_ISSUER=
# OIDC_CLIENT_ID: the "Client ID" of the same provider.
OIDC_CLIENT_ID=
`,
	'settings.yaml': `# Private Foster Care settings. Check them with: npm run settings:check

organization:
  # Shown at the top of every page.
  name: ""
  # A time zone name such as "Europe/Paris".
  timeZone: ""

sessions:
  # Sign out after this many days without use.
  idleDays: 14
  # Sign out after this many days, even if used every day.
  maximumDays: 90
`,
	// The "Client Secret" of the provider, and nothing else.
	'secrets/oidc_client_secret': '',
	// "npm run db:start" fills these in. Nobody needs to know them.
	'secrets/database_admin_password': '',
	'secrets/database_migration_password': '',
	'secrets/database_app_password': ''
};

/** Creates the private files that are missing. A file that exists is never changed. */
export function createPrivateFiles(): { file: string; created: boolean }[] {
	mkdirSync(join(privateDirectory, 'secrets'), { recursive: true });
	return Object.entries(files).map(([name, contents]) => {
		const file = join(privateDirectory, name);
		const created = !existsSync(file);
		if (created) writeFileSync(file, contents, { mode: 0o600 });
		return { file, created };
	});
}

// Blank, or the made-up name that earlier versions filled in
const unnamed = /^([ \t]+name:)[ \t]*(?:""|''|(["']?)Example Animal Rescue\2)?[ \t]*(?=\r?$)/m;

export const needsOrganizationName = (contents: string) => unnamed.test(contents);

/** Fills in the organization's name. A name that someone chose is kept. */
export const fillOrganizationName = (contents: string, name: string) =>
	contents.replace(unnamed, (_, setting) => `${setting} ${JSON.stringify(name)}`);

/** Fills in a blank time zone. Anything already filled in is kept. */
export function fillBlankTimeZone(contents: string, timeZone: string): string {
	return contents.replace(/^([ \t]+timeZone:)[ \t]*(?:""|'')?[ \t]*(?=\r?$)/m, `$1 "${timeZone}"`);
}

/** Asks for the organization's name if nobody has given it yet, and fills in the time zone. */
export async function completeSettingsFile(askName: () => Promise<string>, timeZone: string): Promise<void> {
	const file = join(privateDirectory, 'settings.yaml');
	const before = readFileSync(file, 'utf8');
	let after = fillBlankTimeZone(before, timeZone);
	if (needsOrganizationName(after)) after = fillOrganizationName(after, await askName());
	if (after !== before) writeFileSync(file, after);
}
