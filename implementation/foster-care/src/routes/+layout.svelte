<script lang="ts">
	import '../app.css';
	import AppearanceChoice from '#lib/components/AppearanceChoice.svelte';

	let { data, children } = $props();
</script>

<a class="skip" href="#content">Skip to content</a>
<header class="site">
	<p class="site-name">Foster Care</p>
	<p class="organization">{data.organization}</p>
</header>
<main id="content" tabindex="-1">
	{@render children()}
</main>
<footer class="site">
	<AppearanceChoice />
</footer>
