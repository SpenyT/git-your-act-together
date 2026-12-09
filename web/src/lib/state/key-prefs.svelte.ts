/**
 * Keyboard preferences kept on this device: whether one-key shortcuts (N, G then a letter, P…) work.
 * Someone on voice control or a screen reader can turn them off (WCAG 2.1.4); Ctrl/⌘ shortcuts stay.
 */
type Prefs = { single: boolean };

export const keyPrefs = $state<Prefs>(read());

function read(): Prefs {
	try {
		return { single: true, ...JSON.parse(localStorage.getItem('keys') ?? '{}') };
	} catch {
		return { single: true }; // no storage, or nothing saved yet
	}
}

export function saveKeyPrefs(patch: Partial<Prefs>) {
	Object.assign(keyPrefs, patch);
	try {
		localStorage.setItem('keys', JSON.stringify(keyPrefs));
	} catch {
		// private window: the choice just doesn't survive a reload
	}
}
