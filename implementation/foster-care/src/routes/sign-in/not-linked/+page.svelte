<script lang="ts">
	let { data } = $props();
</script>

<svelte:head><title>Account not connected | Foster Care</title></svelte:head>

<section class="notice">
	<h1>Your account isn't connected yet</h1>
	<p>You signed in, but this account isn't connected to anyone in Foster Care.</p>
	<p>Share this code with an Administrator:</p>
	<p class="reference">{data.reference}</p>
	<p>After they connect your account, sign in again. The code works for 7 days.</p>
	<a class="button" href="/sign-in">Back to sign in</a>
</section>
