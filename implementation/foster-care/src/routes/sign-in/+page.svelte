<script lang="ts">
	import HomePicture from '#lib/components/HomePicture.svelte';

	let { data } = $props();
	const start = $derived(
		data.returnTo === '/' ? '/sign-in/start' : `/sign-in/start?returnTo=${encodeURIComponent(data.returnTo)}`
	);
</script>

<svelte:head><title>Sign in | Foster Care</title></svelte:head>

<section class="welcome">
	<HomePicture />
	<h1>Welcome</h1>
	{#if data.message}
		<p class="message" role="status">{data.message}</p>
	{/if}
	{#if data.signedOut}
		<p>On a shared device, also sign out of the sign-in service or close the browser.</p>
	{:else}
		<p>Sign in to see your foster animals and their care.</p>
	{/if}
	<!-- A full page load, because the next page belongs to the sign-in service. -->
	<a class="button" href={start} data-sveltekit-reload data-sveltekit-preload-data="false">Sign in</a>
</section>
