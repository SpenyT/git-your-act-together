import { m } from './paraglide/messages.js';
import { embedOf } from './media.js';
import { prefs } from './state/timer-prefs.svelte.js';
import { ui } from './state/ui.svelte.js';
// Ringers for the study timer, synthesised with Web Audio so there are no files to ship: soft
// attacks, low-ish pitches and long fades, so the end of a run nudges rather than startles.
// A stored https:// link is a song ringer instead (YouTube only: Spotify forbids alarm use).

type Note = { f: number; at: number; dur: number; attack?: number; vol?: number };
const SOUNDS: Record<string, { label: () => string; notes: Note[] }> = {
	chime: {
		label: m.sound_chime,
		notes: [
			{ f: 659.3, at: 0, dur: 2.2, attack: 0.025 },
			{ f: 987.8, at: 0.3, dur: 2.6, attack: 0.025, vol: 0.7 }
		]
	},
	bell: {
		// singing bowl: a detuned pair beats slowly, with quiet inharmonic partials
		label: m.sound_bell,
		notes: [
			{ f: 220, at: 0, dur: 5, attack: 0.08 },
			{ f: 221.2, at: 0, dur: 5, attack: 0.08, vol: 0.6 },
			{ f: 597, at: 0, dur: 3, attack: 0.08, vol: 0.22 },
			{ f: 1132, at: 0, dur: 1.8, attack: 0.08, vol: 0.08 }
		]
	},
	beep: {
		// id kept from the old square-wave beeps so saved choices still work; now a marimba
		label: m.sound_beeps,
		notes: [523.3, 659.3, 784].flatMap((f, i) => [
			{ f, at: i * 0.17, dur: 0.9, attack: 0.008 },
			{ f: f * 4, at: i * 0.17, dur: 0.12, attack: 0.004, vol: 0.12 }
		])
	},
	none: { label: m.sound_silent, notes: [] }
};

export const RINGERS = Object.entries(SOUNDS).map(([id, s]) => ({ id, get label() { return s.label(); } }));
export const isSong = (id: string) => /^https?:\/\//.test(id);

let ctx: AudioContext | undefined;
export function ring(id: string) {
	if (isSong(id)) {
		const e = embedOf(id, { autoplay: true });
		if (e?.kind === 'youtube') ui.ringing = e.src;
		return;
	}
	const notes = (SOUNDS[id] ?? SOUNDS.chime).notes;
	if (!notes.length || typeof AudioContext === 'undefined') return;
	ctx ??= new AudioContext();
	void ctx.resume(); // a context made before any click starts suspended
	const t0 = ctx.currentTime;
	const peak = 0.25 * prefs.volume;
	if (peak <= 0) return;
	for (const n of notes) {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.frequency.value = n.f;
		gain.gain.setValueAtTime(0.0001, t0 + n.at);
		gain.gain.exponentialRampToValueAtTime(peak * (n.vol ?? 1), t0 + n.at + (n.attack ?? 0.02));
		gain.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.dur);
		osc.connect(gain).connect(ctx.destination);
		osc.start(t0 + n.at);
		osc.stop(t0 + n.at + n.dur + 0.05);
	}
}
