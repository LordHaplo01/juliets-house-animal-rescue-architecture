<script lang="ts">
	import { refreshAll } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import IssueDetails from '#lib/components/IssueDetails.svelte';
	import Lines from '#lib/components/Lines.svelte';
	import NotSaved from '#lib/components/NotSaved.svelte';
	import PhotoTiles from '#lib/components/PhotoTiles.svelte';

	let { data, form } = $props();
	const issue = $derived(data.issue);
	const animal = $derived(`/animals/${issue.animal.id}`);
	const base = $derived(`${animal}/issues/${issue.id}`);

	$effect(() => {
		if (!issue.preparing) return;
		const timer = setTimeout(() => refreshAll().catch(() => {}), 1500);
		return () => clearTimeout(timer);
	});
</script>

<svelte:head><title>{issue.title}, {issue.animal.name} | Foster Care</title></svelte:head>

<div class="issue-page">
	<p class="crumb"><a href={animal}><Icon name="back" />{issue.animal.name}</a></p>
	<h1>{issue.title}</h1>
	<p class="soft">{issue.statusLabel} · {issue.added}</p>
	{#if form?.message}<NotSaved text={form.message} />{/if}
	{#if data.photoProblem}<NotSaved text="The issue is saved. {data.photoProblem}" />{/if}
	{#if issue.removed}<p class="message-line" role="status">This issue is removed. Its updates and photos are still in {issue.animal.name}'s history.</p>{/if}
	<IssueDetails details={issue.details} description={issue.description} />

	{#if issue.canChange && issue.removed}
		<form class="actions" method="POST" action="?/restore"><button>Restore issue</button></form>
	{:else if issue.canChange}
		<div class="actions">
			<a class="button" href="{animal}/updates/add?issue={issue.id}"><Icon name="plus" />Add check-in</a>
			<a class="button quiet" href="{base}/edit"><Icon name="pencil" />Edit issue</a>
		</div>
		<form class="status-choice" method="POST" action="?/status">
			<span class="label" id="status-label">Status</span>
			<div class="choices" role="group" aria-labelledby="status-label">
				{#each issue.statuses as status (status.id)}
					<button class={{ quiet: !status.current }} name="status" value={status.id} aria-pressed={status.current}>
						{#if status.current}<Icon name="check" />{/if}{status.label}
					</button>
				{/each}
			</div>
		</form>
	{/if}

	{#if issue.photos.length}
		<section class="photos" aria-labelledby="photos">
			<h2 id="photos">Photos, oldest first</h2>
			<div class="days">
				{#each issue.photos as day (day.label)}
					<div class="day">
						<h3>{day.label}</h3>
						<PhotoTiles animalId={issue.animal.id} photos={day.photos} />
					</div>
				{/each}
			</div>
		</section>
	{/if}

	<section class="history" aria-labelledby="check-ins">
		<div class="title-row">
			<h2 id="check-ins">Check-ins</h2>
			{#if issue.canChange && !issue.removed}<a class="button quiet compact" href="{base}/link"><Icon name="plus" />Link saved updates</a>{/if}
		</div>
		<ul class="entries">
			{#each issue.timeline as item (item.kind === 'status' ? item.id : item.checkIn.id)}
				<li>
					{#if item.kind === 'status'}
						<p class="entry"><span class="soft">{item.when}</span><span class="line">{item.text}</span></p>
					{:else}
						<a class="entry" href="{animal}/updates/{item.checkIn.id}">
							<span class="soft">{item.checkIn.when}</span>
							<Lines lines={item.checkIn.lines} note={item.checkIn.note} />
							{#if item.checkIn.photos}<span class="line">{item.checkIn.photos} {item.checkIn.photos === 1 ? 'photo' : 'photos'}</span>{/if}
						</a>
					{/if}
				</li>
			{:else}
				<li><p class="entry soft">No check-ins yet.</p></li>
			{/each}
		</ul>
	</section>

	{#if issue.earlier.length}
		<section class="earlier" aria-labelledby="earlier">
			<h2 id="earlier">Earlier versions</h2>
			<ul class="entries">
				{#each issue.earlier as version (version.id)}
					<li class="entry">
						<strong>{version.title}</strong>
						<IssueDetails details={version.details} description={version.description} />
						<p class="soft">{version.changed}</p>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if issue.canChange && !issue.removed}
		<form class="other-changes" method="POST" action="?/remove"><button class="quiet">Remove this issue</button></form>
	{/if}
</div>
