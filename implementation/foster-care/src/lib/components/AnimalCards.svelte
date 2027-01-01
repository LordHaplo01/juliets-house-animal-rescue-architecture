<script lang="ts">
	import type { AnimalCard } from '#lib/server/foster-care/home.ts';
	import Photo from './Photo.svelte';

	let { animals }: { animals: AnimalCard[] } = $props();
</script>

<ul class="animal-cards">
	{#each animals as animal (animal.id)}
		<li class="animal-card">
			<!-- The name beside it is the same link, so a keyboard and screen reader skip this one. -->
			<a class="card-photo" href="/animals/{animal.id}" tabindex="-1" aria-hidden="true">
				<!-- Styles show the one that suits the screen. -->
				<Photo photo={animal.photo} shape={0.9} pixels={400} described={false} class="beside" />
				<Photo photo={animal.photo} shape={1.6} pixels={960} described={false} class="on-top" />
			</a>
			<div class="card-words">
				<div class="card-title">
					<h2><a href="/animals/{animal.id}">{animal.name}</a></h2>
					{#each animal.issues as issue (issue.id)}
						<a class="issue-tag" href="/animals/{animal.id}/issues/{issue.id}">{issue.title}, {issue.status}</a>
					{:else}
						<span class="soft">No open issues</span>
					{/each}
				</div>
				<dl class="facts">
					<div>
						<dt>Last weight</dt>
						<dd>{#if animal.weight}{animal.weight.text} <span class="soft">{animal.weight.when}</span>{:else}None yet{/if}</dd>
					</div>
					<div><dt>Change</dt><dd>{animal.weight?.change ?? 'Not yet'}</dd></div>
					<div><dt>Latest update</dt><dd>{animal.status}</dd></div>
				</dl>
				{#if animal.canAddUpdate || animal.canAddPhoto}
					<div class="card-actions">
						{#if animal.canAddUpdate}<a class="button" href="/animals/{animal.id}/updates/add">Add update<span class="hidden"> for {animal.name}</span></a>{/if}
						{#if animal.canAddPhoto}<a class="button quiet" href="/animals/{animal.id}/photos/add">Add photo<span class="hidden"> of {animal.name}</span></a>{/if}
					</div>
				{/if}
			</div>
		</li>
	{/each}
</ul>
