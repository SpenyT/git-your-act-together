import { m } from './paraglide/messages.js';
import { keyPrefs } from './state/key-prefs.svelte.js';

/** "G" then a key goes to a page. Letters are the first of the page's name, except where two share one. */
export const GO: { key: string; href: string; label: () => string }[] = [
	{ key: 'h', href: '/', label: m.nav_today },
	{ key: 's', href: '/study', label: m.nav_timer },
	{ key: 'c', href: '/calendar', label: m.nav_calendar },
	{ key: 't', href: '/timeline', label: m.nav_timeline },
	{ key: 'b', href: '/board', label: m.nav_board },
	{ key: 'i', href: '/import', label: m.nav_import },
	{ key: 'o', href: '/organize', label: m.nav_organize },
	{ key: ',', href: '/settings', label: m.nav_settings }
];

/** The modifier key's name on this device. */
export const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

/** How long "G" waits for the key after it. */
export const GO_MS = 1500;

/** Where "G" then `key` goes, if anywhere. */
export const goTo = (key: string) => GO.find((g) => g.key === key.toLowerCase())?.href;

/** True where typing happens: a shortcut must leave those keys alone. */
export const typing = (el: EventTarget | null) => el instanceof Element && !!el.closest('input, textarea, select, [contenteditable]');

type Key = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>;
/** A one-character key pressed without Ctrl, ⌘ or Alt: the kind of shortcut that must be possible to turn off. */
export const plainKey = (e: Key) => e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;

/** True when one-key shortcuts are turned off in Settings and this is one: the handler leaves it alone. */
export const keyOff = (e: Key) => !keyPrefs.single && plainKey(e);
