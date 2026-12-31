<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import Lines from '#lib/components/Lines.svelte';

	let { data } = $props();
</script>

<svelte:head><title>Removed updates for {data.animal.name} | Foster Care</title></svelte:head>

<p class="crumb"><a href="/animals/{data.animal.id}"><Icon name="back" />{data.animal.name}</a></p>
<h1>Removed updates</h1>
{#if data.updates.length}
	<p class="soft">Open an update to restore it.</p>
	<ul class="entries">
		{#each data.updates as update (update.id)}
			<li>
				<a class="entry" href="/animals/{data.animal.id}/updates/{update.id}">
					<span class="soft">{update.when}</span>
					<Lines lines={update.lines} note={update.note} />
				</a>
			</li>
		{/each}
	</ul>
{:else}
	<p class="soft">There are no removed updates.</p>
{/if}
