<script lang="ts">
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { ChosenPhotos } from '#lib/chosen-photos.svelte.ts';
	import { explainNotSaved } from '#lib/photo-choice.ts';
	import type { IssueFields } from '#lib/server/foster-care/issues.ts';
	import Icon from './Icon.svelte';
	import NotSaved from './NotSaved.svelte';
	import PhotoPicker from './PhotoPicker.svelte';
	import PhotosNotSaved from './PhotosNotSaved.svelte';

	interface Props {
		start: IssueFields;
		/** What came back if the form was not saved. */
		result: { problems?: Record<string, string>; message?: string; fields?: IssueFields } | null | undefined;
		/** Only for a new issue. Later photos belong to check-ins. */
		photo?: { maximumMegabytes: number; photoKey: string };
		/** The animal's address */
		animal: string;
		cancel: string;
	}
	let { start, result, photo, animal, cancel }: Props = $props();

	const fields = $derived(result?.fields ?? start);
	const problems = $derived(result?.problems ?? {});
	const photos = new ChosenPhotos();
	let form = $state<HTMLFormElement>();
	let saving = $state(false);
	let failure = $state<ReturnType<typeof explainNotSaved>>();
	/** Set once the issue is saved but some of its photos are not. */
	let savedAt = $state('');

	async function finish() {
		const [issue = '', query] = savedAt.split('?');
		const update = new URLSearchParams(query).get('first');
		if (!update || (await photos.send(`${animal}/updates/${update}?/photo`))) await goto(issue);
	}

	const describe = (name: string) => (problems[name] ? { 'aria-invalid': true, 'aria-describedby': `${name}-problem` } : {});
</script>

{#snippet problem(name: string)}
	{#if problems[name]}<p class="field-problem" id="{name}-problem"><Icon name="alert" />{problems[name]}</p>{/if}
{/snippet}

{#if savedAt}
	<PhotosNotSaved {photos} saved="health issue" again={finish} next={savedAt.split('?')[0] ?? ''} />
{:else}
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
				if (result.type === 'redirect' && photos.list.length) {
					savedAt = result.location;
					return void (await finish());
				}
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
		{#if photo}<input type="hidden" name="requestKey" value={fields.requestKey} />
		{:else}<input type="hidden" name="version" value={fields.version} />{/if}

		<div class="field">
			<label for="title">Title</label>
			<input id="title" name="title" value={fields.title ?? ''} maxlength="60" autocomplete="off" required placeholder="Such as “Nose injury”" {...describe('title')} />
			{@render problem('title')}
			<p class="hint">Only the title is needed. Whatever you leave blank is “Not recorded”.</p>
		</div>
		<div class="field">
			<label for="started">When it started</label>
			<input id="started" type="date" name="started" value={fields.started ?? ''} {...describe('started')} />
			{@render problem('started')}
		</div>
		<div class="field">
			<label for="bodyArea">Body area</label>
			<input id="bodyArea" name="bodyArea" value={fields.bodyArea ?? ''} maxlength="60" autocomplete="off" {...describe('bodyArea')} />
			{@render problem('bodyArea')}
		</div>
		<div class="field">
			<label for="description">Description</label>
			<textarea id="description" name="description" rows="4" maxlength="2000" value={fields.description ?? ''} {...describe('description')}></textarea>
			{@render problem('description')}
		</div>
		<div class="field vet">
			<label for="vet">Seen by a vet</label>
			<select id="vet" name="vet" value={fields.vet ?? ''}>
				<option value="">Not recorded</option>
				<option value="yes">Yes</option>
				<option value="no">No</option>
			</select>
			<div class="when-seen">
				<label for="vetSeen">Date seen</label>
				<input id="vetSeen" type="date" name="vetSeen" value={fields.vetSeen ?? ''} {...describe('vetSeen')} />
				{@render problem('vetSeen')}
			</div>
		</div>
		<div class="field">
			<label for="contagious">Contagious to other cats</label>
			<select id="contagious" name="contagious" value={fields.contagious ?? ''}>
				<option value="">Not recorded</option>
				<option value="yes">Yes</option>
				<option value="no">No</option>
				<option value="not_sure">Not sure</option>
			</select>
		</div>
		{#if photo}
			<div class="field">
				<p class="label">Photos</p>
				<PhotoPicker {photos} {...photo} />
			</div>
		{/if}
		<div class="actions">
			<button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
			<a class="button quiet" href={cancel}>Cancel</a>
		</div>
	</form>
{/if}
