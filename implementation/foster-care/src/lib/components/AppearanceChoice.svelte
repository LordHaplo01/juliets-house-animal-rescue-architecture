<script lang="ts">
	import { onMount } from 'svelte';

	const choices = [
		{ value: 'device', label: 'Same as device' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	];

	let chosen = $state('device');
	let ready = $state(false);

	onMount(() => {
		chosen = document.documentElement.dataset.appearance ?? 'device';
		ready = true;
	});

	function choose(value: string) {
		chosen = value;
		try {
			if (value === 'device') {
				delete document.documentElement.dataset.appearance;
				localStorage.removeItem('appearance');
			} else {
				document.documentElement.dataset.appearance = value;
				localStorage.setItem('appearance', value);
			}
		} catch {
			// Some private browsing modes refuse storage. The choice still applies to this page.
		}
	}
</script>

<!-- Without scripts, the page follows the device and this choice is not shown. -->
{#if ready}
	<fieldset class="appearance">
		<legend>Appearance</legend>
		{#each choices as choice (choice.value)}
			<label>
				<input
					type="radio"
					name="appearance"
					value={choice.value}
					checked={chosen === choice.value}
					onchange={() => choose(choice.value)}
				/>
				<span>{choice.label}</span>
			</label>
		{/each}
	</fieldset>
{/if}
