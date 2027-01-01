<script lang="ts">
	import Icon from './Icon.svelte';

	let { count }: { count: number } = $props();
</script>

{#if count}<span class="issue-mark"><Icon name="alert" />{count} open {count === 1 ? 'issue' : 'issues'}</span>{/if}
