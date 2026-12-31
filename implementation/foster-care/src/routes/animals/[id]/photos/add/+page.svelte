<script lang="ts">
	import { onMount } from 'svelte';
	import { deserialize } from '$app/forms';
	import { goto } from '$app/navigation';
	import FramedPhoto from '#lib/components/FramedPhoto.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import NotSaved from '#lib/components/NotSaved.svelte';
	import PhotoAdjuster from '#lib/components/PhotoAdjuster.svelte';
	import { type Framing, wholePhoto, writeFraming } from '#lib/framing.ts';
	import { acceptedPhotos, explainNotSaved, previewPhoto, suggestTaken } from '#lib/photo-choice.ts';

	let { data, form } = $props();

	interface Chosen {
		/** Stays the same when a photo is sent again, so it is never saved twice. */
		key: string;
		file: File;
		address: string;
		/** 0 if this browser can't show the photo. */
		width: number;
		height: number;
		framing: Framing;
		caption: string;
		taken: string;
		state: 'chosen' | 'saving' | 'saved' | 'not saved';
		problem?: string;
		/** Sending it again would not help. */
		refused?: boolean;
	}

	const most = 20;
	let ready = $state(false);
	let chosen = $state<Chosen[]>([]);
	let saving = $state(false);
	let adjusting = $state<Chosen>();
	let notice = $state('');
	let failure = $state<ReturnType<typeof explainNotSaved>>();
	const unsaved = $derived(chosen.filter((item) => item.state !== 'saved' && !item.refused));
	const count = $derived(`${unsaved.length} ${unsaved.length === 1 ? 'photo' : 'photos'}`);

	onMount(() => {
		ready = true;
		return () => chosen.forEach((item) => URL.revokeObjectURL(item.address));
	});

	async function choose(input: HTMLInputElement) {
		const files = [...(input.files ?? [])];
		// Cleared, so the same photo can be chosen again after it is taken off the list.
		input.value = '';
		const room = Math.max(0, most - chosen.length);
		notice = files.length > room ? `You can add ${most} photos at a time. Save these first, then add the rest.` : '';
		for (const file of files.slice(0, room)) {
			const tooLarge = file.size > data.maximumMegabytes * 1024 ** 2;
			chosen.push({
				key: crypto.randomUUID(),
				file,
				...(await previewPhoto(file)),
				framing: wholePhoto,
				caption: '',
				taken: await suggestTaken(file, data.timeZone),
				state: tooLarge ? 'not saved' : 'chosen',
				problem: tooLarge ? `This photo is larger than ${data.maximumMegabytes} MB. Try a smaller one.` : undefined,
				refused: tooLarge
			});
		}
	}

	function takeOff(item: Chosen) {
		URL.revokeObjectURL(item.address);
		chosen = chosen.filter((other) => other !== item);
	}

	async function send(item: Chosen): Promise<number | undefined> {
		const body = new FormData();
		body.set('requestKey', item.key);
		body.set('caption', item.caption);
		body.set('taken', item.taken);
		body.set('framing', writeFraming(item.framing));
		body.set('photo', item.file, 'photo');
		const response = await fetch(location.pathname, {
			method: 'POST',
			headers: { accept: 'application/json', 'x-sveltekit-action': 'true' },
			body
		});
		// 400 and 429 come with an explanation from the application.
		if (!response.ok && ![400, 429].includes(response.status)) return response.status;
		const result = deserialize<undefined, { message: string }>(await response.text());
		if (result.type === 'failure') {
			item.problem = result.data?.message;
			item.state = 'not saved';
		} else {
			item.state = 'saved';
		}
		return undefined;
	}

	async function save() {
		saving = true;
		failure = undefined;
		for (const item of [...unsaved]) {
			item.state = 'saving';
			item.problem = undefined;
			let status: number | undefined = 0;
			try {
				status = await send(item);
			} catch {
				// No connection, or it was lost partway. Sending again is safe.
			}
			if (status !== undefined) {
				item.state = 'not saved';
				failure = explainNotSaved(status);
				break;
			}
		}
		saving = false;
		if (chosen.every((item) => item.state === 'saved')) await goto(`/animals/${data.animal.id}`);
	}
</script>

<svelte:head><title>Add photo of {data.animal.name} | Foster Care</title></svelte:head>

<div class="narrow">
	<p class="crumb"><a href="/animals/{data.animal.id}"><Icon name="back" />{data.animal.name}</a></p>
	<h1>{chosen.length ? 'Looking good' : `New photos of ${data.animal.name}`}</h1>

	{#if ready}
		{#if chosen.length}
			<ul class="chosen">
				{#each chosen as item, index (item.key)}
					<li class={{ saved: item.state === 'saved' }}>
						{#if item.width}
							<FramedPhoto files={[item]} framing={item.framing} shape={1} pixels={1} alt="Chosen photo {index + 1}" />
						{:else}
							<img src={item.address} alt="Chosen photo {index + 1}" />
						{/if}
						<div>
							{#if item.state === 'saved'}
								<p class="with-icon"><Icon name="check" />Saved</p>
							{:else}
								<label class="field small">
									Caption
									<input bind:value={item.caption} maxlength="200" placeholder="Optional" autocomplete="off" disabled={saving} />
								</label>
								<label class="field small">
									Taken
									<input type="datetime-local" bind:value={item.taken} disabled={saving} />
								</label>
								{#if item.problem}<p class="field-problem" role="alert"><Icon name="alert" />{item.problem}</p>{/if}
								{#if item.state === 'saving'}
									<p class="soft">Saving…</p>
								{:else}
									{#if item.width && !item.refused}
										<button class="quiet adjust" type="button" disabled={saving} onclick={() => (adjusting = item)}>
											<Icon name="frame" />Adjust photo<span class="hidden"> {index + 1}</span>
										</button>
									{/if}
									<button class="plain" type="button" disabled={saving} onclick={() => takeOff(item)}>
										Don't add<span class="hidden"> photo {index + 1}</span>
									</button>
								{/if}
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		{/if}
		{#if notice}<p class="problem" role="alert"><Icon name="alert" /><span>{notice}</span></p>{/if}
		{#if failure}<NotSaved {...failure} />{/if}

		<div class={['sources', chosen.length && 'more']}>
			<!-- On a computer, both would open the same window, so only one is shown. -->
			<label class={['source', 'take', saving && 'off']}>
				<input type="file" accept={acceptedPhotos} capture="environment" disabled={saving} onchange={(event) => choose(event.currentTarget)} />
				<Icon name="camera" />{chosen.length ? 'Take another' : 'Take a photo'}
			</label>
			<label class={['source', saving && 'off']}>
				<input type="file" accept={acceptedPhotos} multiple disabled={saving} onchange={(event) => choose(event.currentTarget)} />
				<Icon name="gallery" />{chosen.length ? 'Choose more' : 'Choose photos'}
			</label>
		</div>
		{#if chosen.length}
			<div class="reach">
				{#if unsaved.length}
					<button type="button" disabled={saving} onclick={save}>{saving ? `Saving, ${count} left…` : `Save ${count}`}</button>
				{:else}
					<a class="button" href="/animals/{data.animal.id}">Done</a>
				{/if}
			</div>
		{/if}
	{/if}

	{#if adjusting}
		<PhotoAdjuster
			files={[adjusting]}
			framing={adjusting.framing}
			save={(framing) => {
				if (adjusting) adjusting.framing = framing;
				return undefined;
			}}
			close={() => (adjusting = undefined)}
		/>
	{/if}

	<noscript>
		{#if form?.message}<p class="problem">{form.message}</p>{/if}
		<form class="form" method="POST" enctype="multipart/form-data">
			<input type="hidden" name="requestKey" value={data.requestKey} />
			<label class="field">Photo <input type="file" name="photo" accept={acceptedPhotos} required /></label>
			<label class="field">Caption (optional) <input name="caption" maxlength="200" /></label>
			<label class="field">Taken (blank means now) <input type="datetime-local" name="taken" /></label>
			<div class="actions"><button type="submit">Save photo</button></div>
		</form>
	</noscript>
</div>
