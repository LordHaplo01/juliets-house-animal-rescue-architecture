import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseDocument } from 'yaml';
import { z } from 'zod';
import type { Pool } from 'pg';
import { recordChange } from './change-history.ts';
import { ConfigurationError } from './configuration.ts';
import { transaction } from './database.ts';
import { weightUnits } from '../../weight.ts';

const text = z.string().refine((value) => value.trim() !== '', 'is blank.');

const label = text.refine((value) => [...value].length <= 40, 'is longer than 40 characters.');

const settingsSchema = z.strictObject({
	organization: z.strictObject({
		name: text,
		timeZone: text.refine((value) => value.trim() === '' || isTimeZone(value), 'is not a known time zone name.'),
		// How everyone sees a value. Another unit can still be typed.
		units: z
			.strictObject({
				weight: z.enum(weightUnits).default('pounds'),
				temperature: z.enum(['fahrenheit', 'celsius']).default('fahrenheit')
			})
			.prefault({})
	}),
	sessions: z
		.strictObject({
			idleDays: z.int().min(1).max(365),
			maximumDays: z.int().min(1).max(365)
		})
		.refine((sessions) => sessions.idleDays <= sessions.maximumDays, 'idleDays must not be more than maximumDays.'),
	// Optional, so a settings file from before photos still works.
	photos: z
		.strictObject({
			maximumMegabytes: z.int().min(1).max(100).default(25),
			maximumMegapixels: z.int().min(1).max(200).default(64)
		})
		.prefault({}),
	// Whom to call about an urgent choice
	contacts: z.record(z.string(), z.strictObject({ name: label, phone: text.refine(canBeDialed, 'is not a phone number.') })).default({}),
	// Changes to the built-in metrics. Foster Care checks that they fit together.
	health: z
		.strictObject({
			shownFirst: z.array(text).optional(),
			metrics: z
				.record(
					z.string(),
					z.strictObject({
						label: label.optional(),
						lowest: z.number().optional(),
						highest: z.number().optional(),
						askAtChange: z.int().min(1).max(1000).optional(),
						breakAfterDays: z.int().min(1).max(365).optional(),
						order: z.array(text).optional(),
						choices: z
							.record(
								z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
								z.strictObject({
									label: label.optional(),
									alone: z.boolean().optional(),
									retired: z.boolean().optional(),
									urgent: text.optional()
								})
							)
							.optional()
					})
				)
				.default({})
		})
		.prefault({})
});

function canBeDialed(value: string): boolean {
	return value.trim() === '' || (/^\+?[\d\s().-]+$/.test(value.trim()) && value.replace(/\D/g, '').length >= 3);
}

export type Settings = z.infer<typeof settingsSchema>;

export interface LoadedSettings {
	settings: Settings;
	/** Changes whenever the file's contents change. */
	fingerprint: string;
}

export function loadSettings(file: string): LoadedSettings {
	let contents: string;
	try {
		contents = readFileSync(file, 'utf8');
	} catch {
		throw new ConfigurationError(["The settings file can't be read. Check SETTINGS_FILE."]);
	}
	return { settings: parseSettings(contents), fingerprint: createHash('sha256').update(contents).digest('hex') };
}

/** Checks the whole file. Problems name the setting and never print its value. */
export function parseSettings(contents: string): Settings {
	const document = parseDocument(contents, { prettyErrors: true, logLevel: 'silent' });
	if (document.errors.length > 0) {
		throw new ConfigurationError(
			document.errors.map((error) => `The settings file is not valid YAML near line ${error.linePos?.[0].line ?? '?'}.`)
		);
	}
	const result = settingsSchema.safeParse(document.toJS());
	if (result.success) return result.data;
	throw new ConfigurationError(result.error.issues.flatMap(describeIssue));
}

function describeIssue(issue: z.core.$ZodIssue): string[] {
	const setting = issue.path.join('.') || 'The settings file';
	switch (issue.code) {
		case 'custom':
			return [`${setting} ${issue.message}`];
		case 'unrecognized_keys':
			return issue.keys.map((key) => `${[...issue.path, key].join('.')} is not a known setting.`);
		case 'too_small':
			return [`${setting} is too small.`];
		case 'too_big':
			return [`${setting} is too large.`];
		case 'invalid_type':
			return [`${setting} is missing or is not the right kind of value (${issue.expected} expected).`];
		default:
			return [`${setting} is not valid.`];
	}
}

function isTimeZone(value: string): boolean {
	try {
		new Intl.DateTimeFormat('en', { timeZone: value });
		return true;
	} catch {
		return false;
	}
}

/** Records in the change history that the settings are different from last time. */
export async function recordSettingsChange(pool: Pool, loaded: LoadedSettings): Promise<boolean> {
	return transaction(pool, async (tx) => {
		// Two copies starting together must not both record the change.
		await tx.query(`SELECT pg_advisory_xact_lock(hashtext('foster-care-settings'))`);
		const last = await tx.query(
			`SELECT after FROM platform.change_event
			 WHERE entity = 'settings' AND entity_id = 'foster-care' ORDER BY id DESC LIMIT 1`
		);
		const before = last.rows[0]?.after ?? null;
		if (before?.fingerprint === loaded.fingerprint) return false;
		await recordChange(tx, {
			actor: { kind: 'system' },
			entity: 'settings',
			entityId: 'foster-care',
			action: before ? 'changed' : 'first recorded',
			before,
			// Sections are named one by one, so contacts are never copied by accident.
			after: {
				fingerprint: loaded.fingerprint,
				organization: loaded.settings.organization,
				sessions: loaded.settings.sessions,
				photos: loaded.settings.photos,
				health: loaded.settings.health
			}
		});
		return true;
	});
}
