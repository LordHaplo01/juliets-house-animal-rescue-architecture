<script lang="ts">
	import '../app.css';
	import AppearanceChoice from '#lib/components/AppearanceChoice.svelte';

	let { data, children } = $props();
</script>

<a class="skip" href="#content">Skip to content</a>
<header class="site">
	<p class="site-name"><a href="/">Foster Care</a></p>
	<p class="organization">{data.organization}</p>
</header>
<main id="content" tabindex="-1">
	{@render children()}
</main>
<footer class="site">
	<AppearanceChoice />
	{#if data.signedIn}
		<form method="POST" action="/sign-out"><button class="plain" type="submit">Sign out</button></form>
	{/if}
</footer>
