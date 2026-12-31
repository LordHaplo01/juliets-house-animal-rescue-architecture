<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { deserialize, enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { acceptedPhotos, explainNotSaved } from '#lib/photo-choice.ts';
	import type { Contact } from '#lib/server/foster-care/metrics.ts';
	import type { FormMetric, Question, UpdateFields, UpdateForm } from '#lib/server/foster-care/updates.ts';
	import Icon from './Icon.svelte';
	import NotSaved from './NotSaved.svelte';
	import PhotoTiles from './PhotoTiles.svelte';
	import UrgentCall from './UrgentCall.svelte';
	import WhichAnimal from './WhichAnimal.svelte';

	interface Props {
		start: UpdateForm;
		/** What came back if the form was not saved. */
		result:
			| {
					problems?: Record<string, string>;
					message?: string;
					fields?: UpdateFields;
					questions?: Question[];
					confirmation?: string;
					contacts?: Contact[];
			  }
			| null
			| undefined;
		title: string;
		/** A correction always shows the time. A new update starts with "Now". */
		correcting: boolean;
		/** Opens "More" when the metric that was tapped is there. */
		wanted?: string | null;
		maximumMegabytes: number;
		/** For the one photo that can be added without scripts */
		photoKey: string;
		cancel: string;
	}
	let { start, result, title, correcting, wanted = null, maximumMegabytes, photoKey, cancel }: Props = $props();

	interface Chosen {
		/** Stays the same when a photo is sent again, so it is never saved twice. */
		key: string;
		file: File;
		address: string;
		caption: string;
		state: 'chosen' | 'saving' | 'saved' | 'not saved';
		problem?: string;
	}

	const fields = $derived(result?.fields ?? start.fields);
	const problems = $derived(result?.problems ?? {});
	const questions = $derived(result?.questions ?? []);
	const first = $derived(start.metrics.filter((metric) => metric.first));
	const others = $derived(start.metrics.filter((metric) => !metric.first));
	const moreOpen = $derived(others.some((metric) => metric.id === wanted || fields[metric.id]?.some(Boolean) || problems[metric.id]));
	const value = (name: string) => fields[name]?.[0] ?? '';

	let form = $state<HTMLFormElement>();
	let ready = $state(false);
	let saving = $state(false);
	let failure = $state<ReturnType<typeof explainNotSaved>>();
	let photos = $state<Chosen[]>([]);
	let photoNotice = $state('');
	/** Set once the update is saved but some of its photos are not. */
	let savedAt = $state('');
	// svelte-ignore state_referenced_locally
	let calling = $state<Contact[]>(result?.contacts ?? []);
	let callState = $state<'saving' | 'saved' | 'not saved'>('not saved');
	const waiting = $derived(photos.filter((photo) => photo.state !== 'saved'));

	onMount(() => {
		ready = true;
		return () => photos.forEach((photo) => URL.revokeObjectURL(photo.address));
	});

	/** Keeps choices that can't go together apart. The server checks this too. */
	function keepApart(metric: FormMetric, input: HTMLInputElement) {
		if (!input.checked) return;
		const alone = (id: string) => metric.one || metric.choices.some((choice) => choice.id === id && choice.alone);
		for (const other of form?.querySelectorAll<HTMLInputElement>(`input[name="${metric.id}"]:checked`) ?? []) {
			if (other !== input && (alone(input.value) || alone(other.value))) other.checked = false;
		}
	}

	function choosePhotos(input: HTMLInputElement) {
		photoNotice = '';
		for (const file of input.files ?? []) {
			if (photos.length >= 20) photoNotice = 'You can add 20 photos at a time.';
			else if (file.size > maximumMegabytes * 1024 ** 2) photoNotice = `A photo larger than ${maximumMegabytes} MB was left out.`;
			else photos.push({ key: crypto.randomUUID(), file, address: URL.createObjectURL(file), caption: '', state: 'chosen' });
		}
		// Cleared, so the same photo can be chosen again after it is taken off the list.
		input.value = '';
	}

	function takeOff(photo: Chosen) {
		URL.revokeObjectURL(photo.address);
		photos = photos.filter((other) => other !== photo);
	}

	async function sendPhoto(photo: Chosen): Promise<void> {
		photo.state = 'saving';
		photo.problem = undefined;
		const body = new FormData();
		body.set('requestKey', photo.key);
		body.set('caption', photo.caption);
		body.set('photo', photo.file, 'photo');
		let status: number | undefined;
		try {
			const response = await fetch(`${savedAt.split('?')[0]}?/photo`, {
				method: 'POST',
				headers: { accept: 'application/json', 'x-sveltekit-action': 'true' },
				body
			});
			status = response.status;
			// 400 and 429 come with an explanation from the application.
			if (response.ok || status === 400 || status === 429) {
				const answer = deserialize<undefined, { message: string }>(await response.text());
				if (answer.type !== 'failure') return void (photo.state = 'saved');
				photo.problem = answer.data?.message;
			}
		} catch {
			// No connection, or it was lost partway. Sending again is safe.
		}
		photo.state = 'not saved';
		photo.problem ??= status === 401 ? "Not saved, because you're signed out. Sign in in another tab, then try again." : 'Not saved. Check your connection, then try again.';
	}

	/** The update is already safe. Each photo is sent on its own, so one problem doesn't affect the rest. */
	async function finish() {
		saving = true;
		for (const photo of [...waiting]) await sendPhoto(photo);
		saving = false;
		// If the message to call is still open, the next page shows it again.
		if (photos.every((photo) => photo.state === 'saved')) await goto(savedAt);
	}

	function urgentContacts(sent: FormData): Contact[] {
		const chosen = start.metrics.flatMap((metric) =>
			metric.choices.filter((choice) => choice.contact && sent.getAll(metric.id).includes(choice.id)).flatMap((choice) => choice.contact ?? [])
		);
		return chosen.filter((contact, index) => chosen.findIndex((other) => other.phone === contact.phone) === index);
	}

	const describe = (name: string) => (problems[name] ? { 'aria-invalid': true, 'aria-describedby': `${name}-problem` } : {});
</script>

{#snippet problem(name: string)}
	{#if problems[name]}<p class="field-problem" id="{name}-problem"><Icon name="alert" />{problems[name]}</p>{/if}
{/snippet}

{#snippet unit(name: string, options: [string, string][])}
	<div class="choices units">
		{#each options as [option, label] (option)}
			<label class="choice"><input type="radio" {name} value={option} checked={value(name) === option} /><span>{label}</span></label>
		{/each}
	</div>
{/snippet}

{#snippet entry(metric: FormMetric)}
	{#if metric.kind === 'words'}
		<div class="field" id={metric.id}>
			<label for="{metric.id}-words">{metric.label}</label>
			<textarea id="{metric.id}-words" name={metric.id} rows="2" maxlength="500" placeholder="What you gave" value={value(metric.id)} {...describe(metric.id)}></textarea>
			{@render problem(metric.id)}
		</div>
	{:else}
		<fieldset class={['field', metric.kind]} id={metric.id}>
			<legend>{metric.label}</legend>
			{#if metric.kind === 'weight'}
				<!-- Styles show the boxes that match the unit, so this also works without scripts. -->
				<div class="numbers in-pounds">
					<label class="number"><input name="pounds" value={value('pounds')} inputmode="decimal" maxlength="7" autocomplete="off" {...describe('weight')} /> lb</label>
					<label class="number"><input name="ounces" value={value('ounces')} inputmode="decimal" maxlength="7" autocomplete="off" {...describe('weight')} /> oz</label>
				</div>
				<div class="numbers in-grams">
					<label class="number"><input name="grams" value={value('grams')} inputmode="decimal" maxlength="9" autocomplete="off" {...describe('weight')} /> g</label>
				</div>
				{@render problem('weight')}
				{@render unit('weightUnit', [['pounds', 'lb and oz'], ['grams', 'grams']])}
			{:else if metric.kind === 'temperature'}
				<div class="numbers">
					<label class="number">
						<input name="temperature" value={value('temperature')} inputmode="decimal" maxlength="7" autocomplete="off" {...describe('temperature')} />
						<span class="hidden">degrees</span>
					</label>
				</div>
				{@render problem('temperature')}
				{@render unit('temperatureUnit', [['fahrenheit', '°F'], ['celsius', '°C']])}
			{:else}
				<!-- Tapping a choice again clears it, so nothing has to stay chosen. -->
				<div class="choices">
					{#each metric.choices as choice (choice.id)}
						<label class="choice">
							<input
								type="checkbox"
								name={metric.id}
								value={choice.id}
								checked={fields[metric.id]?.includes(choice.id) ?? false}
								onchange={(event) => keepApart(metric, event.currentTarget)}
								{...describe(metric.id)}
							/><span>{choice.label}</span>
						</label>
					{/each}
				</div>
				{@render problem(metric.id)}
			{/if}
		</fieldset>
	{/if}
{/snippet}

<WhichAnimal animal={start.animal} {title} />

{#if savedAt}
	<!-- Only when a photo could not be sent. The update itself can't be sent twice from here. -->
	<p class="with-icon saved-note" role="status"><Icon name="check" />Your update is saved.</p>
	<ul class="chosen">
		{#each photos as photo, index (photo.key)}
			<li>
				<img src={photo.address} alt="Chosen photo {index + 1}" />
				<div>
					{#if photo.state === 'saved'}<p class="with-icon"><Icon name="check" />Saved</p>
					{:else if photo.state === 'not saved'}<p class="field-problem" role="alert"><Icon name="alert" />{photo.problem}</p>
					{:else}<p class="soft">Saving…</p>{/if}
				</div>
			</li>
		{/each}
	</ul>
	<div class="actions">
		<button type="button" disabled={saving} onclick={finish}>{saving ? 'Saving photos…' : 'Try the photos again'}</button>
		<a class="button quiet" href={savedAt}>Continue without them</a>
	</div>
{:else}
	<form
		class="form large"
		method="POST"
		enctype="multipart/form-data"
		novalidate
		bind:this={form}
		{@attach enhance(({ formData }) => {
			saving = true;
			failure = undefined;
			// Shown right away, whatever happens to the update.
			const contacts = urgentContacts(formData);
			callState = 'saving';
			calling = contacts;
			return async ({ result, update }) => {
				if (result.type === 'redirect') {
					callState = 'saved';
					if (photos.length === 0) return void (await update());
					savedAt = result.location;
					return void (await finish());
				}
				saving = false;
				callState = 'not saved';
				// Everything typed stays on the page unless it was saved.
				if (result.type === 'error') {
					failure = explainNotSaved(result.status ?? result.error.status);
					return;
				}
				await update({ reset: false });
				await tick();
				(document.querySelector<HTMLElement>('.question') ?? form?.querySelector<HTMLElement>('[aria-invalid]'))?.focus();
			};
		})}
	>
		{#if failure}<NotSaved {...failure} />{:else if result?.message ?? problems.form}<NotSaved text={result?.message ?? problems.form ?? ''} />{/if}

		{#if questions.length}
			<section class="question" tabindex="-1" aria-labelledby="question">
				<h2 id="question">Is this right?</h2>
				<p class="soft">Not saved yet. This only checks for typing errors.</p>
				{#each questions as question (question.metric)}
					<p class="asked"><strong>{question.label} {question.entered}</strong><br />{question.last}</p>
				{/each}
				<div class="actions">
					<button name="confirmed" value={result?.confirmation} disabled={saving}>{saving ? 'Saving…' : 'Save it anyway'}</button>
					<a class="button quiet" href="#{questions[0]?.metric}">Change it</a>
				</div>
			</section>
		{/if}

		{#if correcting}
			<input type="hidden" name="version" value={value('version')} />
			<div class="field">
				<label for="occurred">Date and time</label>
				<input id="occurred" type="datetime-local" name="occurred" value={value('occurred')} {...describe('occurred')} />
				{@render problem('occurred')}
			</div>
		{:else}
			<input type="hidden" name="requestKey" value={value('requestKey')} />
		{/if}

		<p class="hint">Fill in anything you like. Whatever you leave blank is “Not recorded”.</p>
		{#each first as metric (metric.id)}{@render entry(metric)}{/each}

		<div class="field">
			<label for="note">Note</label>
			<textarea id="note" name="note" rows="3" maxlength="2000" value={value('note')} {...describe('note')}></textarea>
			{@render problem('note')}
		</div>

		{#if others.length}
			<details class="more" open={moreOpen}>
				<summary>More</summary>
				{#each others as metric (metric.id)}{@render entry(metric)}{/each}
			</details>
		{/if}

		<div class="field">
			<p class="label">Photos</p>
			{#if start.photos.length}<div class="photos-alone"><PhotoTiles animalId={start.animal.id} photos={start.photos} /></div>{/if}
			{#if photos.length}
				<ul class="chosen">
					{#each photos as photo, index (photo.key)}
						<li>
							<img src={photo.address} alt="Chosen photo {index + 1}" />
							<div>
								<label class="field small">Caption <input bind:value={photo.caption} maxlength="200" placeholder="Optional" autocomplete="off" /></label>
								<button class="plain" type="button" onclick={() => takeOff(photo)}>Don't add<span class="hidden"> photo {index + 1}</span></button>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
			{#if photoNotice}<p class="field-problem" role="alert"><Icon name="alert" />{photoNotice}</p>{/if}
			{#if ready}
				<div class="sources more">
					<label class="source">
						<input type="file" accept={acceptedPhotos} multiple onchange={(event) => choosePhotos(event.currentTarget)} />
						<Icon name="camera" />{photos.length ? 'Add more photos' : 'Add photos'}
					</label>
				</div>
			{/if}
			<input type="hidden" name="photoCount" value={photos.length} />
			<noscript>
				<input type="hidden" name="photoKey" value={photoKey} />
				<label class="field">Photo (optional) <input type="file" name="photo" accept={acceptedPhotos} /></label>
			</noscript>
		</div>

		{#if !correcting}
			<fieldset class="field time">
				<legend>When</legend>
				<div class="choices">
					{#each [['now', 'Now'], ['other', 'Another time']] as [option, label] (option)}
						<label class="choice"><input type="radio" name="when" value={option} checked={value('when') === option} /><span>{label}</span></label>
					{/each}
				</div>
				<div class="when-other">
					<input type="datetime-local" name="occurred" value={value('occurred')} aria-label="Date and time" {...describe('occurred')} />
					{@render problem('occurred')}
				</div>
			</fieldset>
		{/if}

		<div class="actions">
			<button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
			<a class="button quiet" href={cancel}>Cancel</a>
		</div>
	</form>
{/if}

{#if calling.length}
	<UrgentCall contacts={calling} progress={callState} close={() => (calling = [])} />
{/if}
