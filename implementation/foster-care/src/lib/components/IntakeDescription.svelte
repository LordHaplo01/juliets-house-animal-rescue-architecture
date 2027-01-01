<script lang="ts">
	import { tick } from 'svelte';
	import { descriptionLimit, type Draft, type KnownAnimal, type OpenForm, type Question, wholeDescription, writeReply } from '#lib/intake.ts';
	import Icon from './Icon.svelte';

	interface Props {
		/** What was sent to the assistant, and what is typed but not sent. Both are saved with the report. */
		description: { sent: string; message: string };
		form: OpenForm;
		/** Scripts are running. Without them, the description is only saved. */
		ready: boolean;
		saving: boolean;
		known: () => KnownAnimal[];
		fillIn: (draft: Draft) => { animals: number; report: boolean };
		problem?: string;
	}
	let { description = $bindable(), form, ready, saving, known, fillIn, problem }: Props = $props();

	// svelte-ignore state_referenced_locally
	let messages = $state<{ from: 'person' | 'assistant'; text: string }[]>(description.sent ? [{ from: 'person', text: description.sent }] : []);
	const asked: Question[] = [];
	let waiting = $state(false);
	let slow = $state(false);
	let notice = $state('');
	let signedOut = $state(false);
	let field: HTMLTextAreaElement;

	const limit = descriptionLimit.toLocaleString('en-US');

	async function send() {
		const text = description.message.trim();
		const whole = wholeDescription(description.sent, text);
		signedOut = false;
		notice = '';
		if (!text) notice = 'Describe what you found first.';
		else if ([...whole].length > descriptionLimit) notice = `That's too long. Everything you write here can have up to ${limit} characters.`;
		if (notice) return field.focus();

		waiting = true;
		const timer = setTimeout(() => (slow = true), 10_000);
		try {
			const response = await fetch('/intake/draft', {
				method: 'POST',
				headers: { 'content-type': 'application/json', accept: 'application/json' },
				body: JSON.stringify({ description: whole, animals: known() })
			});
			const answer: { draft?: Draft; message?: string } = await response.json();
			if (answer.draft) {
				const reply = writeReply(form, fillIn(answer.draft), asked);
				if (reply.asks) asked.push(reply.asks);
				messages.push({ from: 'person', text }, { from: 'assistant', text: reply.text });
				description = { sent: whole, message: '' };
			} else if (response.status === 401) signedOut = true;
			else if (response.status === 429) notice = 'Please wait a few minutes, or fill in the form yourself.';
			else throw new Error('No draft');
		} catch {
			notice = "I couldn't fill in the form this time. Your description is still here. Try again, or fill it in yourself.";
		} finally {
			clearTimeout(timer);
			waiting = slow = false;
		}
		await tick();
		// Unless the person went on to fill in the form
		if (document.activeElement === document.body) field?.focus({ preventScroll: true });
	}
</script>

<section class="panel description-panel" aria-labelledby="describe">
	<h2 id="describe">Describe what you found</h2>
	<div class="messages" role="log" aria-label="Messages">
		{#each messages as message, index (index)}
			<p class={['message', message.from]}><span class="hidden">{message.from === 'person' ? 'You:' : 'Reply:'}</span> {message.text}</p>
		{/each}
	</div>
	<input type="hidden" name="description" value={description.sent} />
	<div class="field">
		<label for="message">{messages.length ? 'Message' : 'Description'}</label>
		<textarea
			id="message" name="message" rows="4" maxlength={descriptionLimit} placeholder="Type here, or fill in the form yourself"
			bind:this={field} bind:value={description.message} readonly={waiting}
			aria-describedby={problem ? 'message-problem message-hint' : 'message-hint'} aria-invalid={problem ? true : undefined}
		></textarea>
		{#if problem}<p class="field-problem" id="message-problem"><Icon name="alert" />{problem}</p>{/if}
		<p class="hint" id="message-hint">
			Please don't include another person's name, phone number, email, or home address. What you write is saved with the report, and everyone who is signed in can read it.
		</p>
	</div>
	<div role="status">
		{#if waiting}<p class="soft">{slow ? 'This is taking a while. You can fill in the form yourself.' : 'Reading your description…'}</p>{/if}
	</div>
	<div role="alert">
		{#if notice}<p class="field-problem"><Icon name="alert" />{notice}</p>{/if}
		{#if signedOut}
			<p class="field-problem"><Icon name="alert" /><span>You're signed out. Your description is still here. <a href="/sign-in" target="_blank">Sign in in a new tab</a>, then come back and try again.</span></p>
		{/if}
	</div>
	{#if ready}
		<div class="actions"><button type="button" disabled={waiting || saving} onclick={send}>{waiting ? 'Waiting…' : 'Fill in the form'}</button></div>
	{/if}
</section>
