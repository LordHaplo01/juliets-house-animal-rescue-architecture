<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import AccountMenu from '#lib/components/AccountMenu.svelte';

	let { data, children } = $props();
	const path = $derived(page.url.pathname);
	const current = (home: string, section: string) => (path === home ? 'page' : path.startsWith(section) ? 'true' : undefined);
</script>

<a class="skip" href="#content">Skip to content</a>
<header class="site">
	<div class="inside">
		<div class="brand">
			<p class="site-name">{#if data.person}<a href="/">Foster Care</a>{:else}Foster Care{/if}</p>
			<p class="organization">{data.organization}</p>
		</div>
		{#if data.person}
			<nav class="main-links" aria-label="Main">
				<a href="/" aria-current={current('/', '/animals')}>Animals</a>
				{#if data.canAddIntake}<a href="/intake" aria-current={current('/intake', '/intake/')}>Intake</a>{/if}
			</nav>
			<AccountMenu person={data.person} />
		{/if}
	</div>
</header>
<main id="content" tabindex="-1">
	{@render children()}
</main>
