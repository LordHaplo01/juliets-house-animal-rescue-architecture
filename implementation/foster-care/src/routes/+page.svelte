<script lang="ts">
	import HomePicture from '#lib/components/HomePicture.svelte';

	let { data } = $props();
</script>

<svelte:head><title>Home | Foster Care</title></svelte:head>

<h1>Hello, {data.home.personName}</h1>

<section class="welcome" aria-labelledby="empty">
	<HomePicture />
	<h2 id="empty">No animals yet</h2>
	<p>When a foster animal joins you, you'll find their photo and care here.</p>
</section>

<form class="sign-out" method="POST" action="/sign-out">
	<button class="quiet" type="submit">Sign out</button>
</form>
