<script lang="ts">
	/** Decoration beside words, so screen readers skip it. */
	const paths = {
		camera: 'M4 8h3l1.6-2.4h6.8L17 8h3a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 4 8zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
		gallery: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01',
		plus: 'M12 5v14M5 12h14',
		pin: 'M9 4h6l-1 6 3.5 3.5h-11L10 10zM12 13.5V20',
		back: 'M15 5l-7 7 7 7',
		next: 'M9 5l7 7-7 7',
		pencil: 'M5 19l1-4L16 5l3 3L9 18z',
		turnLeft: 'M4 5v5h5M4.6 10A8 8 0 1 1 4 13.5',
		turnRight: 'M20 5v5h-5M19.4 10A8 8 0 1 0 20 13.5',
		up: 'M12 19V5M6 11l6-6 6 6',
		down: 'M12 5v14M6 13l6 6 6-6',
		left: 'M19 12H5M11 6l-6 6 6 6',
		right: 'M5 12h14M13 6l6 6-6 6',
		frame: 'M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4',
		check: 'M5 12.5l4.5 4.5L19 7.5',
		alert: 'M12 4l9 16H3zM12 10v4.5M12 17.4v.1'
	};
	let { name }: { name: keyof typeof paths } = $props();
</script>

<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={paths[name]} /></svg>
