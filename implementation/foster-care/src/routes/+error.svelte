<script lang="ts">
	import { page } from '$app/state';

	const notFound = $derived(page.status === 404);
	// The message already says what to do.
	const refused = $derived(page.status === 403 || page.status === 413);
</script>

<svelte:head><title>{notFound ? 'Page not found' : 'Something went wrong'} | Foster Care</title></svelte:head>

<section class="notice">
	<h1>{notFound ? "This page doesn't exist" : page.error?.message}</h1>
	{#if !refused}<p>{notFound ? 'The link may be old or mistyped.' : 'Try again in a few minutes.'}</p>{/if}
	{#if page.error?.reference && !notFound && !refused}
		<p>If it keeps happening, share this code with an Administrator: <strong>{page.error.reference}</strong></p>
	{/if}
	<a class="button" href="/">Go to Home</a>
</section>
