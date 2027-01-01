<script lang="ts">
	let { details, description }: { details: { label: string; value: string | null }[]; description: string | null } = $props();
</script>

<dl class="details">
	{#each details as detail (detail.label)}
		<div><dt>{detail.label}</dt><dd class={{ soft: !detail.value }}>{detail.value ?? 'Not recorded'}</dd></div>
	{/each}
</dl>
{#if description}<p class="note-text description">{description}</p>{/if}
