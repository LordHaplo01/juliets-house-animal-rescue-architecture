<script lang="ts">
	import Icon from './Icon.svelte';

	let { text, signIn = false }: { text: string; signIn?: boolean } = $props();
</script>

<p class="problem" role="alert">
	<Icon name="alert" />
	<span>
		{text}
		{#if signIn}
			<!-- A new tab, so this page and what was entered stay open. -->
			<a href="/sign-in" target="_blank">Sign in in a new tab</a>, then come back and save again.
		{/if}
	</span>
</p>
