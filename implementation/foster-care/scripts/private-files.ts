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

/** Fills in a blank organization name and time zone. Anything already filled in is kept. */
export function fillBlankSettings(contents: string, name: string, timeZone: string): string {
	return contents
		.replace(/^([ \t]+name:)[ \t]*(?:""|'')?[ \t]*(?=\r?$)/m, `$1 "${name}"`)
		.replace(/^([ \t]+timeZone:)[ \t]*(?:""|'')?[ \t]*(?=\r?$)/m, `$1 "${timeZone}"`);
}

export function fillBlankSettingsFile(name: string, timeZone: string): void {
	const file = join(privateDirectory, 'settings.yaml');
	const before = readFileSync(file, 'utf8');
	const after = fillBlankSettings(before, name, timeZone);
	if (after !== before) writeFileSync(file, after);
}
