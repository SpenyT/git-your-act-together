import { m } from './paraglide/messages.js';
// Ringers for the study timer, synthesised with Web Audio so there are no files to ship.
// ponytail: built-in tones only; a user's own sound would be an uploaded file played via <audio>.

type Note = { f: number; at: number; dur: number; type?: OscillatorType; vol?: number };
const SOUNDS: Record<string, { label: () => string; notes: Note[] }> = {
	chime: {
		label: m.sound_chime,
		notes: [
			{ f: 784, at: 0, dur: 0.9 },
			{ f: 1175, at: 0.18, dur: 1.2 }
		]
	},
	bell: {
		label: m.sound_bell,
		notes: [
			{ f: 523, at: 0, dur: 2.4 },
			{ f: 1046, at: 0, dur: 1.6, vol: 0.4 },
			{ f: 1568, at: 0, dur: 0.9, vol: 0.2 }
		]
	},
	beep: {
		label: m.sound_beeps,
		notes: [0, 0.25, 0.5].map((at) => ({ f: 988, at, dur: 0.14, type: 'square' as const, vol: 0.25 }))
	},
	none: { label: m.sound_silent, notes: [] }
};

export const RINGERS = Object.entries(SOUNDS).map(([id, s]) => ({ id, get label() { return s.label(); } }));

let ctx: AudioContext | undefined;
export function ring(id: string) {
	const notes = (SOUNDS[id] ?? SOUNDS.chime).notes;
	if (!notes.length || typeof AudioContext === 'undefined') return;
	ctx ??= new AudioContext();
	void ctx.resume(); // a context made before any click starts suspended
	const t0 = ctx.currentTime;
	for (const n of notes) {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = n.type ?? 'sine';
		osc.frequency.value = n.f;
		// quick attack, exponential fade: a struck sound rather than a click
		gain.gain.setValueAtTime(0.0001, t0 + n.at);
		gain.gain.exponentialRampToValueAtTime(0.3 * (n.vol ?? 1), t0 + n.at + 0.01);
		gain.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.dur);
		osc.connect(gain).connect(ctx.destination);
		osc.start(t0 + n.at);
		osc.stop(t0 + n.at + n.dur + 0.05);
	}
}
