<script lang="ts">
	import { onMount } from 'svelte';
	import type { Contact } from '#lib/server/foster-care/metrics.ts';

	interface Props {
		contacts: Contact[];
		/** Whether the update is saved. It never says that anyone was contacted. */
		progress: 'saving' | 'saved' | 'not saved';
		close: () => void;
	}
	let { contacts, progress, close }: Props = $props();
	let dialog: HTMLDialogElement;

	// It is open from the start, so it also appears without scripts. With them, it covers the whole page.
	onMount(() => {
		dialog.removeAttribute('open');
		dialog.showModal();
	});

	const dial = (phone: string) => `tel:${phone.trim().startsWith('+') ? '+' : ''}${phone.replace(/\D/g, '')}`;
</script>

<dialog class="urgent" open aria-labelledby="urgent-title" bind:this={dialog} onclose={close}>
	<div>
		<h2 id="urgent-title">Call now</h2>
		<p>You chose something that needs a phone call. Foster Care has not contacted anyone.</p>
		{#each contacts as contact (contact.phone)}
			<a class="button" href={dial(contact.phone)}>Call {contact.name}<span>{contact.phone}</span></a>
		{/each}
		<p role="status">
			{#if progress === 'saved'}Your update is saved.{:else if progress === 'saving'}Saving your update…{:else}Your update is not saved yet. Call first. Your entries are still here.{/if}
		</p>
		<form method="dialog"><button class="quiet">Close</button></form>
	</div>
</dialog>
