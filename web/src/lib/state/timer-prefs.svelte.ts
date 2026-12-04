/**
 * Study-timer preferences kept on this device (not synced): the focus-mode scene, how fast it
 * moves and how dim it is, and the ringer volume.
 */
export type Scene = 'city' | 'forest' | 'beach' | 'plain';
type Prefs = { scene: Scene; speed: number; dim: number; volume: number };

const DEFAULTS: Prefs = { scene: 'city', speed: 0.5, dim: 0.25, volume: 0.6 };

export const prefs = $state<Prefs>(read());

function read(): Prefs {
	try {
		return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('timer') ?? '{}') };
	} catch {
		return { ...DEFAULTS }; // no storage, or nothing saved yet
	}
}

export function savePrefs(patch: Partial<Prefs>) {
	Object.assign(prefs, patch);
	try {
		localStorage.setItem('timer', JSON.stringify(prefs));
	} catch {
		// private window: prefs just don't survive a reload
	}
}
