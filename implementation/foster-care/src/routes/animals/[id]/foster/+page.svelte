<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import NotSaved from '#lib/components/NotSaved.svelte';
	import { explainNotSaved } from '#lib/photo-choice.ts';

	let { data, form } = $props();
	const { animal, current, fosters } = $derived(data.start);
	/** Someone who no longer has the role can still be the current foster, but can't be chosen. */
	const listed = $derived(fosters.some((foster) => foster.id === current?.id));
	// The page keeps the assignment it was opened with, so a change by someone else is noticed.
	const fields = $derived(form?.fields ?? { foster: listed ? current?.id : '', assignment: data.start.assignment });
	const title = $derived(current ? `Change the foster for ${animal.name}` : `Assign a foster to ${animal.name}`);
	let saving = $state(false);
	let failure = $state<ReturnType<typeof explainNotSaved>>();
</script>

<svelte:head><title>{title} | Foster Care</title></svelte:head>

<div class="narrow">
	<p class="crumb"><a href="/animals/{animal.id}"><Icon name="back" />{animal.name}</a></p>
	<h1>{title}</h1>
	<form
		class="form"
		method="POST"
		novalidate
		{@attach enhance(() => {
			saving = true;
			failure = undefined;
			return async ({ result, update }) => {
				saving = false;
				if (result.type === 'error') failure = explainNotSaved(result.status ?? result.error.status);
				else await update({ reset: false, refreshAll: result.type === 'redirect' });
			};
		})}
	>
		{#if failure}<NotSaved {...failure} />{:else if form?.message}<NotSaved text={form.message} />{/if}
		<input type="hidden" name="assignment" value={fields.assignment} />
		{#if fosters.length}
			<div class="field">
				<label for="foster">Foster</label>
				<select id="foster" name="foster" value={fields.foster} {...form?.problem ? { 'aria-invalid': true, 'aria-describedby': 'foster-problem' } : {}}>
					{#if !listed}<option value="">Choose a foster</option>{/if}
					{#each fosters as foster (foster.id)}<option value={foster.id}>{foster.name}</option>{/each}
				</select>
				{#if form?.problem}<p class="field-problem" id="foster-problem"><Icon name="alert" />{form.problem}</p>{/if}
				<p class="hint">
					{current ? `Now with ${current.name}. The new foster can change the record right away, and ${current.name} can then only view it.` : 'They can change the record right away.'}
				</p>
			</div>
			<div class="actions">
				<button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
				<a class="button quiet" href="/animals/{animal.id}">Cancel</a>
			</div>
		{:else}
			<p>Nobody has the foster role yet, so there is no one to choose.</p>
		{/if}
	</form>
</div>
