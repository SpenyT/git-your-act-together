/**
 * Study-timer preferences kept on this device (not synced): the focus-mode scene, how fast it
 * moves and how dim it is, the study-music link and whether its player is open, the ringer volume, and which music services are connected (by id).
 */
export type Scene = 'city' | 'forest' | 'beach' | 'plain';
type Prefs = { scene: Scene; speed: number; dim: number; music: string; musicOpen: boolean; volume: number; linked: string[] };

const DEFAULTS: Prefs = { scene: 'city', speed: 0.5, dim: 0.25, music: '', musicOpen: false, volume: 0.6, linked: [] };

export const prefs = $state<Prefs>(read());

function read(): Prefs {
	try {
		return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('timer') ?? '{}') };
	} catch {
		return { ...DEFAULTS }; // no storage, or nothing saved yet
	}
}

/** Remember that a music service is (or is no longer) connected on this device. */
export const setLinked = (id: string, on: boolean) => savePrefs({ linked: [...prefs.linked.filter((x) => x !== id), ...(on ? [id] : [])] });

export function savePrefs(patch: Partial<Prefs>) {
	Object.assign(prefs, patch);
	try {
		localStorage.setItem('timer', JSON.stringify(prefs));
	} catch {
		// private window: prefs just don't survive a reload
	}
}
