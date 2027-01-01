<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { ChosenPhotos } from '#lib/chosen-photos.svelte.ts';
	import {
		addAnimal,
		animalLimits,
		applyDraft,
		type Draft,
		type Field,
		type FormAnimal,
		knownAnimals,
		mostAnimals,
		nameAnimals,
		openForm,
		removeAnimal,
		reportLimits,
		typedAnimal,
		type TypedIntake
	} from '#lib/intake.ts';
	import { explainNotSaved } from '#lib/photo-choice.ts';
	import type { IntakeForm, SavedIntake } from '#lib/server/foster-care/intakes.ts';
	import Icon from './Icon.svelte';
	import IntakeDescription from './IntakeDescription.svelte';
	import NotSaved from './NotSaved.svelte';
	import PhotoPicker from './PhotoPicker.svelte';

	interface Props {
		start: IntakeForm;
		/** What came back if the form was not saved, or if an animal was added without scripts */
		result: { problems?: Record<string, string>; fields?: TypedIntake; saved?: SavedIntake } | null | undefined;
		/** Without it, the description is hidden and the rest works the same. */
		assistant: boolean;
		maximumMegabytes: number;
	}
	let { start, result, assistant, maximumMegabytes }: Props = $props();

	// With scripts, the form stays open here, so nothing that arrives later can replace what was typed.
	// svelte-ignore state_referenced_locally
	const typed = result?.fields ?? start.fields;
	const open = $state(openForm(typed));
	let description = $state({ sent: typed.description, message: typed.message });
	let foster = $state(typed.foster);
	const problems = $derived(result?.problems ?? {});
	const names = $derived(nameAnimals(open.animals.map(typedAnimal)));
	const shaded = $derived([open.report, ...open.animals.map((animal) => animal.fields)].some((fields) => Object.values(fields).some((field) => field.from === 'assistant')));

	let element = $state<HTMLFormElement>();
	let ready = $state(false);
	let saving = $state(false);
	let sendingPhotos = $state(false);
	let failure = $state<ReturnType<typeof explainNotSaved>>();
	onMount(() => void (ready = true));

	// Made outside the template, because the template doesn't follow changes to what it makes itself.
	const photos = new Map<number, ChosenPhotos>();
	const photosOf = (number: number) => photos.get(number) as ChosenPhotos;
	function makeRoomForPhotos() {
		for (const { number } of open.animals) if (!photos.has(number)) photos.set(number, new ChosenPhotos());
	}
	makeRoomForPhotos();
	const photoCount = $derived(open.animals.reduce((count, animal) => count + photosOf(animal.number).list.length, 0));

	async function add(event: MouseEvent) {
		event.preventDefault();
		const added = addAnimal(open);
		makeRoomForPhotos();
		await tick();
		if (added) element?.querySelector<HTMLElement>(`#name-${added.number}`)?.focus();
	}

	async function remove(event: MouseEvent, number: number) {
		event.preventDefault();
		removeAnimal(open, number);
		await tick();
		element?.querySelector<HTMLElement>('.add-animal')?.focus();
	}

	function fillIn(draft: Draft) {
		const filled = applyDraft(open, draft, (number) => photosOf(number).list.length > 0);
		makeRoomForPhotos();
		return filled;
	}

	/** The intake is safe now. Each photo is sent on its own, and the report names any that must be added again. */
	async function finish({ id, animals }: SavedIntake) {
		sendingPhotos = true;
		const again: string[] = [];
		for (const [index, { number }] of open.animals.entries()) {
			const own = photosOf(number);
			const animal = animals[index];
			if (!animal || !own.list.length || (await own.send(`/animals/${animal}/photos/add`))) continue;
			own.list.forEach((photo, place) => photo.state !== 'saved' && again.push(`photo=${animal}.${place + 1}`));
		}
		await goto(`/intake/${[id, ['saved', ...again].join('&')].join('?')}`);
	}

	const describe = (key: string, field?: Field) => {
		const about = [problems[key] && `${key}-problem`, field?.from === 'assistant' && 'shaded'].filter(Boolean).join(' ');
		return { ...(problems[key] && { 'aria-invalid': true as const }), ...(about && { 'aria-describedby': about }) };
	};
</script>

{#snippet problem(key: string)}
	{#if problems[key]}<p class="field-problem" id="{key}-problem"><Icon name="alert" />{problems[key]}</p>{/if}
{/snippet}

{#snippet words(field: Field, key: string, label: string, most: number, hint = '')}
	<div class="field">
		<label for={key}>{label}</label>
		<input
			id={key} name={key} maxlength={most} autocomplete="off" class={{ filled: field.from === 'assistant' }}
			bind:value={field.value} oninput={() => (field.from = 'person')} {...describe(key, field)}
		/>
		{@render problem(key)}
		{#if hint}<p class="hint">{hint}</p>{/if}
	</div>
{/snippet}

{#snippet lines(field: Field, key: string, label: string, most: number, rows: number)}
	<div class="field full">
		<label for={key}>{label}</label>
		<textarea
			id={key} name={key} maxlength={most} {rows} class={{ filled: field.from === 'assistant' }}
			bind:value={field.value} oninput={() => (field.from = 'person')} {...describe(key, field)}
		></textarea>
		{@render problem(key)}
	</div>
{/snippet}

{#snippet choice(field: Field, key: string, label: string, blank: string, options: [string, string][], changed: () => void)}
	<div class="field">
		<label for={key}>{label}</label>
		<select
			id={key} name={key} class={{ filled: field.from === 'assistant' }} bind:value={field.value}
			onchange={() => { field.from = 'person'; changed(); }} {...describe(key, field)}
		>
			<option value="">{blank}</option>
			{#each options as [value, name] (value)}<option {value}>{name}</option>{/each}
		</select>
		{@render problem(key)}
	</div>
{/snippet}

{#snippet found(animal: FormAnimal, { number, fields }: FormAnimal, index: number)}
	<fieldset class="found">
		<legend>Animal {index + 1}</legend>
		<input type="hidden" name="animal" value={number} />
		<input type="hidden" name="word-{number}" value={animal.word} />
		<div class="two">
			{@render words(fields.name, `name-${number}`, 'Name', animalLimits.name, fields.name.value.trim() ? '' : `If this is blank, the name will be “${names[index]}”.`)}
			{@render choice(fields.species, `species-${number}`, 'Kind of animal', 'Not set', start.species, () => (animal.word = ''))}
			{@render words(fields.age, `age-${number}`, 'Age', animalLimits.age, 'In your own words, such as “about 8 weeks” or “young”.')}
			{@render choice(fields.sex, `sex-${number}`, 'Sex', 'Not sure', start.sexes, () => {})}
			{@render words(fields.markings, `markings-${number}`, 'Color or markings', animalLimits.markings)}
			{@render words(fields.breed, `breed-${number}`, 'Breed', animalLimits.breed)}
			{@render lines(fields.condition, `condition-${number}`, 'Condition', animalLimits.condition, 2)}
			{@render lines(fields.behavior, `behavior-${number}`, 'Behavior', animalLimits.behavior, 2)}
			{@render lines(fields.notes, `notes-${number}`, 'Notes', animalLimits.notes, 2)}
			<div class="full">
				<PhotoPicker photos={photosOf(number)} {maximumMegabytes} of="animal {index + 1}" />
				{#if open.animals.length > 1}
					<button class="plain" formaction="?/animals" name="change" value="remove-{number}" disabled={saving} onclick={(event) => remove(event, number)}>
						Remove animal {index + 1}
					</button>
				{/if}
			</div>
		</div>
	</fieldset>
{/snippet}

<form
	class={['intake', assistant && 'with-description']}
	method="POST"
	action="?/save"
	novalidate
	bind:this={element}
	{@attach enhance(() => {
		saving = true;
		failure = undefined;
		return async ({ result, update }) => {
			if (result.type === 'success' && result.data?.saved) return void (await finish(result.data.saved as SavedIntake));
			if (result.type === 'redirect') return void (await update());
			saving = false;
			// Everything typed stays on the page unless it was saved.
			if (result.type === 'error') {
				failure = explainNotSaved(result.status ?? result.error.status);
				return;
			}
			await update({ reset: false });
			await tick();
			element?.querySelector<HTMLElement>('[aria-invalid]')?.focus();
		};
	})}
>
	<!-- The Enter key uses the first button. A saved report can't be changed, so Enter must never save one. -->
	<button class="hidden" formaction="?/animals" tabindex="-1" aria-hidden="true" disabled={ready}>Keep going</button>
	<input type="hidden" name="requestKey" value={typed.requestKey} />
	<input type="hidden" name="next" value={open.next} />
	<input type="hidden" name="photoCount" value={photoCount} />

	{#if assistant}
		<IntakeDescription bind:description form={open} {ready} {saving} {fillIn} known={() => knownAnimals(open)} problem={problems.message} />
	{/if}

	<section class="panel" aria-labelledby="report">
		<div class="title-row">
			<h2 id="report">Report</h2>
			<span class="soft">Added by {start.recordedBy}</span>
		</div>
		<div role="status">
			{#if shaded}<p class="shaded-note" id="shaded"><span class="swatch"></span>Shaded answers came from your description. Check them before you save.</p>{/if}
		</div>
		<p class="hint">
			Fill in whatever you know. Nothing is required except one animal. Please don't include another person's name, phone number, email, or home address.
		</p>
		{#if failure}<NotSaved {...failure} />{:else if problems.form}<NotSaved text={problems.form} />{/if}

		<div class="two">
			{@render words(open.report.where, 'where', 'Where', reportLimits.where)}
			{@render words(open.report.when, 'when', 'When', reportLimits.when, 'In your own words, such as “this morning”.')}
			<div class="field">
				<label for="foundOn">Exact date, if you know it</label>
				<input
					id="foundOn" type="date" name="foundOn" class={{ filled: open.report.foundOn.from === 'assistant' }}
					bind:value={open.report.foundOn.value} oninput={() => (open.report.foundOn.from = 'person')} {...describe('foundOn', open.report.foundOn)}
				/>
				{@render problem('foundOn')}
			</div>
			{@render lines(open.report.notes, 'notes', 'General notes', reportLimits.notes, 2)}
		</div>

		{#each open.animals as animal, index (animal.number)}{@render found(animal, animal, index)}{/each}
		{#if open.animals.length < mostAnimals}
			<button class="quiet add-animal" formaction="?/animals" name="change" value="add" disabled={saving} onclick={add}><Icon name="plus" />Add another animal</button>
		{/if}
		<noscript><p class="hint">After you save, you can add photos on each animal's page.</p></noscript>

		{#if start.fosters}
			<div class="field foster">
				<label for="foster">Who will foster {open.animals.length === 1 ? 'this animal' : 'them'}?</label>
				<select id="foster" name="foster" bind:value={foster} {...describe('foster')}>
					<option value="none">No one yet</option>
					{#each start.fosters as person (person.id)}<option value={person.id}>{person.name}</option>{/each}
				</select>
				{@render problem('foster')}
			</div>
		{/if}

		<div class="actions">
			<button type="submit" disabled={saving}>{sendingPhotos ? 'Saving photos…' : saving ? 'Saving…' : 'Save intake'}</button>
			<a class="button quiet" href="/">Cancel</a>
		</div>
	</section>
</form>
