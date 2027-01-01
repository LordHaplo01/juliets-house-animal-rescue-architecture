<script lang="ts">
	import type { WeightHistory } from '#lib/server/foster-care/weights.ts';

	let { history, base }: { history: WeightHistory; base: string } = $props();
	const chart = $derived(history.chart);
	/** The weight nearest the pointer */
	let near = $state<number>();
	const pointed = $derived(near === undefined ? undefined : chart?.points[near]);

	function findNearest(event: PointerEvent & { currentTarget: SVGElement }) {
		const box = event.currentTarget.getBoundingClientRect();
		const at = ((event.clientX - box.left) / box.width) * 100;
		const distance = (x: number) => Math.abs(x - at);
		near = chart?.points.reduce((best, point, index, all) => (distance(point.x) < distance(all[best]?.x ?? Infinity) ? index : best), 0);
	}
</script>

<div class="weight-history">
	{#if chart}
		<!-- Positions are in percent, so the picture fits any width and the words keep their size. -->
		<div class="chart">
			<svg class="weight-labels" aria-hidden="true">
				{#each chart.weights as mark (mark.y)}<text x="100%" y="{mark.y}%" dy="0.32em">{mark.label}</text>{/each}
			</svg>
			<svg class="plot" role="img" aria-label={chart.summary} onpointermove={findNearest} onpointerdown={findNearest} onpointerleave={() => (near = undefined)}>
				{#each chart.weights as mark (mark.y)}<line class="grid" x1="0%" x2="100%" y1="{mark.y}%" y2="{mark.y}%" />{/each}
				{#if pointed}<line class="pointer" x1="{pointed.x}%" x2="{pointed.x}%" y1="0%" y2="100%" />{/if}
				{#each chart.lines as line, index (index)}<line class="weight-line" x1="{line.x1}%" y1="{line.y1}%" x2="{line.x2}%" y2="{line.y2}%" />{/each}
				{#each chart.points as point, index (index)}<circle class={{ pointed: index === near }} cx="{point.x}%" cy="{point.y}%" r={index === near ? 6 : 4} />{/each}
			</svg>
			<svg class="date-labels" aria-hidden="true">
				{#each chart.dates as date, index (date.x)}
					<text class={{ first: index === 0 && chart.dates.length > 1, last: index > 0 && index === chart.dates.length - 1 }} x="{date.x}%" y="1em">{date.label}</text>
				{/each}
			</svg>
		</div>
	{/if}
	{#if history.table.length > 1 || history.more || history.all}
		<div class="chart-notes">
			<p class="soft">{#if pointed}<strong>{pointed.weight}</strong> {pointed.when}{:else}{history.range}{/if}</p>
			{#if history.more}<a href="{base}?weights=all" data-sveltekit-noscroll>Show all weights</a>
			{:else if history.all}<a href={base} data-sveltekit-noscroll>Show recent weights</a>{/if}
			{#if history.table.length > 1}
				<details>
					<summary>Weights as a list</summary>
					<table>
						<thead><tr><th scope="col">When</th><th scope="col">Weight</th></tr></thead>
						<tbody>{#each history.table as row, index (index)}<tr><td>{row.when}</td><td>{row.weight}</td></tr>{/each}</tbody>
					</table>
				</details>
			{/if}
		</div>
	{/if}
</div>
