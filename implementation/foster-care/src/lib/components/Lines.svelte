<script lang="ts">
	import type { Line } from '#lib/server/foster-care/updates.ts';
	import Icon from './Icon.svelte';

	let { lines, note }: { lines: Line[]; note: string | null } = $props();
</script>

{#each lines as line (line.metric)}
	<span class="line">
		<span class="soft">{line.label}</span>
		<strong>{line.text}</strong>
		{#if line.urgent}<span class="urgent-mark"><Icon name="alert" />Marked urgent</span>{/if}
	</span>
{/each}
{#if note}<span class="line note-text">{note}</span>{/if}
