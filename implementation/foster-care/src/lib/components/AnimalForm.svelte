<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { type Framing, wholePhoto, writeFraming } from '#lib/framing.ts';
	import { acceptedPhotos, explainNotSaved, previewPhoto, suggestTaken } from '#lib/photo-choice.ts';
	import type { AnimalForm } from '#lib/server/foster-care/animals.ts';
	import FramedPhoto from './FramedPhoto.svelte';
	import Icon from './Icon.svelte';
	import NotSaved from './NotSaved.svelte';
	import PhotoAdjuster from './PhotoAdjuster.svelte';

	interface Props {
		start: AnimalForm;
		/** What came back if the form could not be saved. */
		result: { problems?: Record<string, string>; message?: string; fields?: AnimalForm['fields'] } | null | undefined;
		species: [string, string][];
		sexes: [string, string][];
		/** Only for a new animal. */
		photo?: { maximumMegabytes: number; timeZone: string; requestKey: string };
		save: string;
		cancel: string;
	}
	let { start, result, species, sexes, photo, save, cancel }: Props = $props();

	const fields = $derived(result?.fields ?? start.fields);
	const problems = $derived(result?.problems ?? {});
	let form: HTMLFormElement;
	let saving = $state(false);
	let failure = $state<ReturnType<typeof explainNotSaved>>();
	let picture = $state<{ address: string; width: number; height: number; taken: string; framing: Framing }>();
	let adjusting = $state(false);
	let pictureProblem = $state('');

	onMount(() => () => picture && URL.revokeObjectURL(picture.address));

	async function choosePhoto(input: HTMLInputElement) {
		if (picture) URL.revokeObjectURL(picture.address);
		picture = undefined;
		pictureProblem = '';
		const file = input.files?.[0];
		if (!file || !photo) return;
		if (file.size > photo.maximumMegabytes * 1024 ** 2) {
			input.value = '';
			pictureProblem = `That photo is larger than ${photo.maximumMegabytes} MB. Choose a smaller one.`;
			return;
		}
		picture = { ...(await previewPhoto(file)), taken: await suggestTaken(file, photo.timeZone), framing: wholePhoto };
	}

	const describe = (name: string) => (problems[name] ? { 'aria-invalid': true, 'aria-describedby': `${name}-problem` } : {});
</script>

{#snippet problem(name: string)}
	{#if problems[name]}<p class="field-problem" id="{name}-problem"><Icon name="alert" />{problems[name]}</p>{/if}
{/snippet}

<form
	class="form"
	method="POST"
	enctype="multipart/form-data"
	novalidate
	bind:this={form}
	{@attach enhance(() => {
		saving = true;
		failure = undefined;
		return async ({ result, update }) => {
			saving = false;
			// Everything typed stays on the page unless it was saved.
			if (result.type === 'error') {
				failure = explainNotSaved(result.status ?? result.error.status);
				return;
			}
			await update({ reset: false });
			await tick();
			form?.querySelector<HTMLElement>('[aria-invalid]')?.focus();
		};
	})}
>
	{#if failure}<NotSaved {...failure} />{:else if result?.message}<NotSaved text={result.message} />{/if}

	{#if photo}
		<div class="field">
			<label class={['photo-choice', picture && 'chosen']}>
				<input type="file" name="photo" accept={acceptedPhotos} onchange={(event) => choosePhoto(event.currentTarget)} />
				{#if picture}
					{#if picture.width}
						<FramedPhoto files={[picture]} framing={picture.framing} shape="own" pixels={1} alt="The one you chose" />
					{:else}
						<img src={picture.address} alt="The one you chose" />
					{/if}
					<span class="pill">Change photo</span>
				{:else}
					<Icon name="camera" />
					<span>Add a photo <small>optional</small></span>
				{/if}
			</label>
			{#if pictureProblem}<p class="field-problem" role="alert"><Icon name="alert" />{pictureProblem}</p>{/if}
			<input type="hidden" name="photoKey" value={photo.requestKey} />
			{#if picture}
				{#if picture.width}
					<button class="quiet adjust" type="button" onclick={() => (adjusting = true)}><Icon name="frame" />Adjust photo</button>
				{/if}
				<input type="hidden" name="framing" value={writeFraming(picture.framing)} />
				<label class="field small">Photo taken <input type="datetime-local" name="taken" bind:value={picture.taken} /></label>
			{/if}
		</div>
		<input type="hidden" name="requestKey" value={fields.requestKey} />
	{:else}
		<input type="hidden" name="version" value={fields.version} />
	{/if}

	<div class="field">
		<label for="name">Name</label>
		<input id="name" name="name" value={fields.name ?? ''} maxlength="60" autocomplete="off" required {...describe('name')} />
		{@render problem('name')}
		{#if photo}<p class="hint">A temporary label is fine. You can change it, and everything below is optional.</p>{/if}
	</div>

	{#if start.fosters.length}
		<div class="field">
			<label for="foster">Foster</label>
			<select id="foster" name="foster" value={fields.foster ?? ''} {...describe('foster')}>
				<option value="">Choose a foster</option>
				{#each start.fosters as foster (foster.id)}<option value={foster.id}>{foster.name}</option>{/each}
			</select>
			{@render problem('foster')}
		</div>
	{/if}

	<div class="field">
		<label for="personalLine">In a few words</label>
		<input
			id="personalLine"
			name="personalLine"
			value={fields.personalLine ?? ''}
			maxlength="140"
			placeholder="Falls asleep in the food bowl"
			autocomplete="off"
			{...describe('personalLine')}
		/>
		{@render problem('personalLine')}
		<p class="hint">What makes them special. It appears under their photo.</p>
	</div>

	<div class="pair">
		<div class="field">
			<label for="species">Kind of animal</label>
			<select id="species" name="species" value={fields.species ?? ''} {...describe('species')}>
				<option value="">Not set</option>
				{#each species as [value, label] (value)}<option {value}>{label}</option>{/each}
			</select>
			{@render problem('species')}
		</div>
		<div class="field">
			<label for="sex">Sex</label>
			<select id="sex" name="sex" value={fields.sex ?? ''} {...describe('sex')}>
				<option value="">Not sure</option>
				{#each sexes as [value, label] (value)}<option {value}>{label}</option>{/each}
			</select>
			{@render problem('sex')}
		</div>
	</div>

	<div class="field">
		<label for="markings">Color or markings</label>
		<input id="markings" name="markings" value={fields.markings ?? ''} maxlength="100" autocomplete="off" {...describe('markings')} />
		{@render problem('markings')}
	</div>

	<fieldset class="field birth">
		<legend>Birthday</legend>
		<div class="choices">
			{#each [['unknown', 'Not sure'], ['estimated', 'About this old'], ['exact', 'Exact date']] as [value, label] (value)}
				<label class="choice"><input type="radio" name="birth" {value} checked={fields.birth === value} /><span>{label}</span></label>
			{/each}
		</div>
		<!-- Styles show the field that matches the choice, so this also works without scripts. -->
		<div class="when-estimated">
			<div class="age">
				<input
					name="ageAmount"
					value={fields.ageAmount ?? ''}
					inputmode="numeric"
					maxlength="3"
					autocomplete="off"
					aria-label="Age today"
					{...describe('ageAmount')}
				/>
				<select name="ageUnit" value={fields.ageUnit || 'weeks'} aria-label="Days, weeks, months, or years">
					<option value="days">days old</option>
					<option value="weeks">weeks old</option>
					<option value="months">months old</option>
					<option value="years">years old</option>
				</select>
			</div>
			{@render problem('ageAmount')}
		</div>
		<div class="when-exact">
			<input type="date" name="birthDate" value={fields.birthDate ?? ''} aria-label="Date of birth" {...describe('birthDate')} />
			{@render problem('birthDate')}
		</div>
	</fieldset>

	<div class="field litter">
		<label for="litter">Litter</label>
		<select id="litter" name="litter" value={fields.litter ?? ''} {...describe('litter')}>
			<option value="">No litter</option>
			<option value="new">New litter…</option>
			{#each start.litters as litter (litter.id)}
				<option value={litter.id}>{litter.name}{litter.animals ? ` (${litter.animals})` : ''}</option>
			{/each}
		</select>
		{@render problem('litter')}
		<div class="when-new">
			<label for="newLitter">Name of the new litter</label>
			<input id="newLitter" name="newLitter" value={fields.newLitter ?? ''} maxlength="60" autocomplete="off" {...describe('newLitter')} />
			{@render problem('newLitter')}
		</div>
	</div>

	<div class="actions">
		<button type="submit" disabled={saving}>{saving ? 'Saving…' : save}</button>
		<a class="button quiet" href={cancel}>Cancel</a>
	</div>
</form>

{#if adjusting && picture}
	<PhotoAdjuster
		files={[picture]}
		framing={picture.framing}
		save={(framing) => {
			if (picture) picture.framing = framing;
			return undefined;
		}}
		close={() => (adjusting = false)}
	/>
{/if}
