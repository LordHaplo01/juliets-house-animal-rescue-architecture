import { ConfigurationError } from '../platform/configuration.ts';
import type { Settings } from '../platform/settings.ts';

/**
 * What an update can record. These identifiers are permanent, because saved entries use
 * them. Settings can change labels, order, choices, and limits, and mark a choice urgent.
 */
export interface Contact {
	name: string;
	phone: string;
}

export interface Choice {
	id: string;
	label: string;
	/** Says that nothing is wrong, or that there is nothing to report, so it can't be combined with others. */
	alone: boolean;
	/** Clearly ordinary, so it can be shown in green. Never true for an urgent choice. */
	ordinary: boolean;
	/** No longer offered. Earlier entries keep it. */
	retired: boolean;
	/** Whom to call. Only an urgent choice has one. */
	contact: Contact | null;
}

export interface Metric {
	id: string;
	label: string;
	kind: 'weight' | 'temperature' | 'choices' | 'words';
	/** Shown before "More". */
	first: boolean;
	/** Only one choice at a time. */
	one: boolean;
	choices: Choice[];
	/** In grams or Celsius. A number outside these is questioned, never refused. */
	lowest: number;
	highest: number;
	/** Percent. A weight this different from the last one is questioned. */
	askAtChange: number;
	/** The weight chart leaves its line open after this many days without a weight. */
	breakAfterDays: number;
}

type BuiltIn = { label: string; kind?: Metric['kind']; more?: true; one?: true; choices?: Record<string, string>; alone?: string; ordinary?: string[] } & Partial<
	Pick<Metric, 'lowest' | 'highest' | 'askAtChange' | 'breakAfterDays'>
>;

const builtIn: Record<string, BuiltIn> = {
	// These limits catch typing errors. They are not guidance about health.
	weight: { label: 'Weight', kind: 'weight', lowest: 30, highest: 50_000, askAtChange: 25, breakAfterDays: 14 },
	eating: {
		label: 'Eating',
		one: true,
		choices: { ate_well: 'Ate well', ate_some: 'Ate some', ate_little: 'Ate very little', did_not_eat: "Didn't eat" },
		ordinary: ['ate_well']
	},
	stool: {
		label: 'Stool',
		choices: {
			firm: 'Firm',
			soft: 'Soft',
			loose: 'Loose',
			watery: 'Watery',
			bloody: 'Bloody',
			black_tarry: 'Black or tarry',
			none_seen: 'None seen'
		},
		alone: 'none_seen',
		ordinary: ['firm']
	},
	urine: {
		label: 'Urine',
		choices: {
			usual: 'Usual amount',
			more: 'More than usual',
			less: 'Less than usual',
			straining: 'Straining',
			blood: 'Blood seen',
			none_seen: 'None seen'
		},
		alone: 'none_seen',
		ordinary: ['usual']
	},
	eyes_nose: {
		label: 'Eyes and nose',
		choices: { clear: 'Clear', watery: 'Watery', discharge: 'Colored discharge', crusty: 'Crusty or swollen', sneezing: 'Sneezing' },
		alone: 'clear',
		ordinary: ['clear']
	},
	energy: {
		label: 'Energy',
		one: true,
		choices: { playful: 'Playful', normal: 'Normal', quiet: 'Quiet', weak: 'Weak or hard to wake' },
		ordinary: ['playful', 'normal']
	},
	temperature: { label: 'Temperature', kind: 'temperature', lowest: 32, highest: 43 },
	skin_coat: {
		label: 'Skin and coat',
		more: true,
		choices: { healthy: 'Looks healthy', fleas: 'Fleas', hair_loss: 'Hair loss', sores: 'Rash or sores' },
		alone: 'healthy',
		ordinary: ['healthy']
	},
	ears: {
		label: 'Ears',
		more: true,
		choices: { clean: 'Clean', dirty: 'Dirty', scratching: 'Scratching', red: 'Red or swollen' },
		alone: 'clean',
		ordinary: ['clean']
	},
	mouth_gums: {
		label: 'Mouth and gums',
		more: true,
		choices: { pink: 'Pink', pale: 'Pale', red: 'Red or sore', drooling: 'Drooling' },
		alone: 'pink',
		ordinary: ['pink']
	},
	belly: {
		label: 'Belly',
		more: true,
		choices: { soft: 'Soft', round: 'Round', hard: 'Hard or swollen', sore: 'Sore' },
		alone: 'soft',
		ordinary: ['soft']
	},
	vomiting: { label: 'Vomiting', more: true, one: true, choices: { none: 'None', once: 'Once', more: 'More than once' }, ordinary: ['none'] },
	medication: { label: 'Medication', kind: 'words', more: true }
};

export const metricIds = Object.keys(builtIn);

const known = new WeakMap<Settings, Metric[]>();

/** The metrics in the order they are shown. Refuses settings that don't make sense together. */
export function metricsFor(settings: Settings): Metric[] {
	let metrics = known.get(settings);
	if (!metrics) known.set(settings, (metrics = combine(settings)));
	return metrics;
}

function combine({ health, contacts }: Settings): Metric[] {
	const problems: string[] = [];
	for (const id of Object.keys(health.metrics)) {
		if (!builtIn[id]) problems.push(`health.metrics.${id} is not a known metric.`);
	}
	for (const id of health.shownFirst ?? []) {
		if (!builtIn[id]) problems.push('health.shownFirst names something that is not a known metric.');
	}

	const metrics = Object.entries(builtIn).map(([id, start]): Metric => {
		const wanted = health.metrics[id] ?? {};
		const setting = `health.metrics.${id}`;
		const kind = start.kind ?? 'choices';
		if (kind !== 'choices' && (wanted.choices || wanted.order)) problems.push(`${setting} doesn't have choices.`);
		if (kind !== 'weight' && wanted.askAtChange !== undefined) problems.push(`${setting}.askAtChange is only for weight.`);
		if (kind !== 'weight' && wanted.breakAfterDays !== undefined) problems.push(`${setting}.breakAfterDays is only for weight.`);
		if (kind !== 'weight' && kind !== 'temperature' && (wanted.lowest !== undefined || wanted.highest !== undefined)) {
			problems.push(`${setting} doesn't have a lowest or highest value.`);
		}
		const lowest = wanted.lowest ?? start.lowest ?? -Infinity;
		const highest = wanted.highest ?? start.highest ?? Infinity;
		if (lowest >= highest) problems.push(`${setting}.lowest must be less than highest.`);

		const choices = [...new Set([...Object.keys(start.choices ?? {}), ...Object.keys(wanted.choices ?? {})])].map((choice): Choice => {
			const change = wanted.choices?.[choice];
			const label = change?.label ?? start.choices?.[choice];
			if (!label) problems.push(`${setting}.choices.${choice} needs a label.`);
			const contact = change?.urgent === undefined ? null : (contacts[change.urgent] ?? null);
			if (change?.urgent !== undefined && !contact) {
				problems.push(`${setting}.choices.${choice}.urgent must name someone listed under contacts.`);
			}
			return {
				id: choice,
				label: label ?? '',
				alone: change?.alone ?? start.alone === choice,
				ordinary: contact === null && (start.ordinary?.includes(choice) ?? false),
				retired: change?.retired ?? false,
				contact
			};
		});
		const order = wanted.order ?? [];
		if (order.some((choice) => !choices.some((item) => item.id === choice))) problems.push(`${setting}.order names something that is not a choice.`);
		return {
			id,
			label: wanted.label ?? start.label,
			kind,
			first: health.shownFirst ? health.shownFirst.includes(id) : !start.more,
			one: start.one ?? false,
			choices: inOrder(choices, order),
			lowest,
			highest,
			askAtChange: wanted.askAtChange ?? start.askAtChange ?? Infinity,
			breakAfterDays: wanted.breakAfterDays ?? start.breakAfterDays ?? Infinity
		};
	});
	if (problems.length > 0) throw new ConfigurationError([...new Set(problems)]);
	return inOrder(metrics, health.shownFirst ?? []);
}

/** The named ones first, then the rest as they were. */
function inOrder<T extends { id: string }>(items: T[], order: string[]): T[] {
	const place = (item: T) => (order.includes(item.id) ? order.indexOf(item.id) : order.length);
	return [...items].sort((one, other) => place(one) - place(other));
}
