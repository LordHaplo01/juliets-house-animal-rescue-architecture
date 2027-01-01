<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import AppearanceChoice from './AppearanceChoice.svelte';

	let { person }: { person: { name: string; initial: string } } = $props();
	let menu: HTMLDetailsElement;
	let button: HTMLElement;

	afterNavigate(() => void (menu.open = false));

	function close() {
		menu.open = false;
		button.focus({ preventScroll: true });
	}

	function clickOutside(event: MouseEvent) {
		if (!menu.open || (event.target instanceof Node && menu.contains(event.target))) return;
		// Something else that was selected, such as a field, keeps the focus.
		const focused = document.activeElement;
		if (!focused || focused === document.body || focused.id === 'content' || menu.contains(focused)) close();
		else menu.open = false;
	}

	function press(event: KeyboardEvent) {
		if (event.key === 'Escape' && menu.open) close();
	}
</script>

<svelte:window onclick={clickOutside} onkeydown={press} />

<!-- The browser opens and closes this by itself, so signing out also works without scripts. -->
<details class="account" bind:this={menu}>
	<summary aria-label="{person.name}, account and appearance" bind:this={button}>{person.initial}</summary>
	<div class="account-menu">
		<AppearanceChoice />
		<form method="POST" action="/sign-out"><button class="plain" type="submit">Sign out</button></form>
	</div>
</details>
