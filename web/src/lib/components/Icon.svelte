<script lang="ts" module>
	export type IconName =
		| 'plus'
		| 'check'
		| 'x'
		| 'today'
		| 'timeline'
		| 'settings'
		| 'alert'
		| 'trash'
		| 'logout'
		| 'sun'
		| 'moon'
		| 'arrow'
		| 'external'
		| 'copy'
		| 'import'
		| 'calendar'
		| 'pin'
		| 'left'
		| 'right'
		| 'timer'
		| 'play'
		| 'pause'
		| 'dice'
		| 'keys'
		| 'search'
		| 'user'
	| 'expand'
	| 'focus'
	| 'board'
	| 'load'
	| 'agenda'
	| 'lock'
	| 'organize'
	| 'folder'
	| 'tag'
	| 'resort'
	| 'panel-right'
	| 'archive';
</script>

<script lang="ts">
	// One drawn set: 24px grid, 1.75 stroke, round caps and joins.
	let { name, size = 18 }: { name: IconName; size?: number } = $props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.75"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
>
	{#if name === 'plus'}
		<path d="M12 5v14M5 12h14" />
	{:else if name === 'check'}
		<path d="M5 12.5l4.5 4.5L19 7" />
	{:else if name === 'x'}
		<path d="M6 6l12 12M18 6L6 18" />
	{:else if name === 'today'}
		<rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" />
		<circle cx="12" cy="15" r="1.6" fill="currentColor" stroke="none" />
	{:else if name === 'timeline'}
		<!-- a route: two stations running to a ringed terminus -->
		<path d="M7 12h2.5M13.5 12h2" /><circle cx="5" cy="12" r="2" /><circle cx="11.5" cy="12" r="2" /><circle cx="19" cy="12" r="3.2" />
	{:else if name === 'settings'}
		<path d="M4 7h9M18 7h2M4 17h3M12 17h8" /><circle cx="15.5" cy="7" r="2.3" /><circle cx="9.5" cy="17" r="2.3" />
	{:else if name === 'alert'}
		<path d="M12 4L21 19.5H3z" /><path d="M12 10v4" /><circle cx="12" cy="16.8" r="0.4" fill="currentColor" />
	{:else if name === 'trash'}
		<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" />
	{:else if name === 'search'}
		<circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" />
	{:else if name === 'keys'}
		<rect x="2.5" y="6" width="19" height="12" rx="2.5" /><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M7 14h10" />
	{:else if name === 'user'}
		<circle cx="12" cy="8.5" r="3.5" /><path d="M5 19.5c1.2-3.3 3.8-5 7-5s5.8 1.7 7 5" />
	{:else if name === 'expand'}
		<path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15" />
	{:else if name === 'focus'}
		<!-- a target: one thing in the middle -->
		<circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="1.1" fill="currentColor" />
	{:else if name === 'logout'}
		<path d="M14 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H14M10 12h10M16.5 8.5L20 12l-3.5 3.5" />
	{:else if name === 'sun'}
		<circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
	{:else if name === 'moon'}
		<path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z" />
	{:else if name === 'arrow'}
		<path d="M5 12h14M13 6l6 6-6 6" />
	{:else if name === 'external'}
		<path d="M10 5H8a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-2M12 12l8-8M14 4h6v6" />
	{:else if name === 'copy'}
		<rect x="8.5" y="8.5" width="11" height="11" rx="2.5" /><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
	{:else if name === 'import'}
		<path d="M12 4v10M8 10l4 4 4-4" /><path d="M4.5 14.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3" />
	{:else if name === 'calendar'}
		<rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01" />
	{:else if name === 'archive'}
		<!-- a box with its lid on -->
		<rect x="3.5" y="4.5" width="17" height="4.5" rx="1.5" /><path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4" />
	{:else if name === 'panel-right'}
		<rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M14.5 4.5v15" />
	{:else if name === 'pin'}
		<path d="M9 4h6M10 4v5.5L7 13h10l-3-3.5V4M12 13v7" />
	{:else if name === 'left'}
		<path d="M14.5 6l-6 6 6 6" />
	{:else if name === 'right'}
		<path d="M9.5 6l6 6-6 6" />
	{:else if name === 'timer'}
		<circle cx="12" cy="13.5" r="7.5" /><path d="M12 9.5v4l2.5 2M9.5 3h5" />
	{:else if name === 'play'}
		<path d="M8 5.5v13l10.5-6.5z" />
	{:else if name === 'pause'}
		<path d="M9 5.5v13M15 5.5v13" />
	{:else if name === 'load'}
		<!-- a day's sessions: bars rising from a baseline toward a dashed day's-hours line -->
		<path d="M3.5 20.5h17M3.5 5.5h2M8 5.5h2M12.5 5.5h2M17 5.5h3.5" /><rect x="5.5" y="12" width="3.5" height="5.5" rx="1" /><rect x="10.25" y="8.5" width="3.5" height="9" rx="1" /><rect x="15" y="14" width="3.5" height="3.5" rx="1" />
	{:else if name === 'agenda'}
		<!-- a list of days: a date mark, then its line -->
		<path d="M4 6.5h2M4 12h2M4 17.5h2M9.5 6.5h10.5M9.5 12h10.5M9.5 17.5h7" />
	{:else if name === 'board'}
		<rect x="3.5" y="4.5" width="4.5" height="15" rx="1.5" /><rect x="9.75" y="4.5" width="4.5" height="9.5" rx="1.5" /><rect x="16" y="4.5" width="4.5" height="12" rx="1.5" />
	{:else if name === 'organize'}
		<path d="M12 4.5l8.5 4.5-8.5 4.5L3.5 9z" /><path d="M3.5 13l8.5 4.5 8.5-4.5" /><path d="M3.5 16.5L12 21l8.5-4.5" />
	{:else if name === 'folder'}
		<path d="M3.5 7.5a2 2 0 012-2h4l2 2.5h7a2 2 0 012 2v7.5a2 2 0 01-2 2h-13a2 2 0 01-2-2z" />
	{:else if name === 'tag'}
		<path d="M3.5 5.5a2 2 0 012-2h5.2a2 2 0 011.4.6l8 8a2 2 0 010 2.8l-5.2 5.2a2 2 0 01-2.8 0l-8-8a2 2 0 01-.6-1.4z" /><path d="M8 8h.01" />
	{:else if name === 'lock'}
		<rect x="5" y="10.5" width="14" height="9.5" rx="2.5" /><path d="M8.5 10.5V8a3.5 3.5 0 017 0v2.5" />
	{:else if name === 'resort'}
		<path d="M19.5 12a7.5 7.5 0 11-2.2-5.3" /><path d="M19.5 4v4.5H15" />
	{:else if name === 'dice'}
		<rect x="4" y="4" width="16" height="16" rx="3.5" /><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01" />
	{/if}
</svg>
