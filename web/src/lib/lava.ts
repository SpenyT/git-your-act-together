// The lava lamp behind dragging work on the Timeline: nodes are drawn as wax. Two that meet fuse slowly (rings first,
// then the dark centres), a neck stretches and thins as one is pulled out of the other, and when it snaps both wobble.
// It draws into one SVG over the route and takes the real nodes' place while it runs; the caller hides those.

export interface Ball {
	/** Centre, in pixels from the left of the route. */
	x: number;
	/** Radius of the whole node, border included. */
	r: number;
}
export interface Lava {
	/** Where the dragged ball is now, and which of the other balls (by index) it has taken in: they flow into it, and back out if it lets go of them. */
	to(x: number, absorbed?: number[]): void;
	/** Let go: drift to `x`, merge, and call `done` once the wax is still. */
	settle(x: number, done: () => void): void;
	/** Remove it at once. */
	stop(): void;
}

/** How thick the neck is (in px, half-width) between two balls `dist` apart: none past `reach`. */
export function neck(dist: number, reach: number, max: number): number {
	return dist >= reach ? 0 : max * Math.pow(1 - dist / reach, 0.8);
}

/** One ball made of several, keeping their area: what the dragged node looks like once it has taken others in. */
export const merged = (rs: number[]): number => Math.sqrt(rs.reduce((a, r) => a + r * r, 0));

let seq = 0;
const NS = 'http://www.w3.org/2000/svg';

export function lava(
	track: HTMLElement,
	o: { day: number; others: Ball[]; src?: Ball & { to: number }; mov: Ball & { from?: number } }
): Lava {
	const id = `lava${++seq}`;
	const svg = document.createElementNS(NS, 'svg');
	svg.setAttribute('class', 'lava');
	svg.setAttribute('aria-hidden', 'true');
	svg.setAttribute('width', String(track.scrollWidth));
	svg.setAttribute('height', String(track.clientHeight));
	svg.innerHTML = `<defs><filter id="${id}" x="-2%" y="-60%" width="104%" height="220%"><feGaussianBlur stdDeviation="3"/><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9"/></filter></defs><g filter="url(#${id})" style="fill:var(--c)"></g><g filter="url(#${id})" style="fill:var(--surface)"></g>`;
	track.append(svg);
	const [ring, core] = svg.querySelectorAll('g');
	const cy = track.clientHeight / 2;
	const reach = o.day * 1.35;
	const s = { target: o.mov.x, x: o.mov.x, r: o.mov.from ?? o.mov.r, srcR: o.src?.r ?? 0, ripple: 0, neck: 0, t: 0, settling: false, left: 0, done: null as null | (() => void), raf: 0 };
	const cur = o.others.map((b) => b.r);
	let taken = new Set<number>();
	let movR = o.mov.r;
	const disc = (x: number, r: number) => (r > 0 ? `<circle cx="${x.toFixed(1)}" cy="${cy}" r="${r.toFixed(2)}"/>` : '');

	const frame = () => {
		s.t++;
		s.x += (s.target - s.x) * (s.settling ? 0.08 : 0.2);
		s.r += (movR - s.r) * 0.12;
		s.srcR += ((o.src?.to ?? 0) - s.srcR) * 0.12;
		s.ripple *= 0.94;
		const wob = (phase: number) => 1 + 0.18 * s.ripple * Math.sin(s.t * 0.5 + phase);
		let out = '';
		let inn = '';
		const add = (x: number, r: number) => {
			out += disc(x, r + 0.8);
			inn += disc(x, r - 1.4);
		};
		o.others.forEach((b, i) => {
			cur[i] += ((taken.has(i) ? 0 : b.r) - cur[i]) * 0.18;
			if (cur[i] > 0.3) add(b.x, cur[i]);
		});
		add(s.x, s.r * wob(0));
		if (o.src) {
			const w = neck(Math.abs(s.x - o.src.x), reach, 6.5); // a little thicker than the 8px bar
			if (s.neck > 0.6 && w === 0) s.ripple = 1; // it just snapped
			s.neck = w;
			add(o.src.x, s.srcR * wob(1.6));
			for (let i = 1; i < 6; i++) out += disc(o.src.x + ((s.x - o.src.x) * i) / 6, w * (1 - 0.4 * Math.sin((Math.PI * i) / 6)));
		}
		ring.innerHTML = out;
		core.innerHTML = inn;
		s.left++;
		const still = Math.abs(s.x - s.target) < 0.5 && s.ripple < 0.05;
		if (s.settling && (still || s.left > 240)) {
			svg.remove();
			s.done?.();
			return;
		}
		s.raf = requestAnimationFrame(frame);
	};
	s.raf = requestAnimationFrame(frame);

	return {
		to: (x, absorbed = []) => {
			s.target = x;
			taken = new Set(absorbed);
			movR = merged([o.mov.r, ...absorbed.map((i) => o.others[i]?.r ?? 0)]);
		},
		settle: (x, done) => {
			s.target = x;
			s.settling = true;
			s.left = 0;
			s.done = done;
		},
		stop: () => {
			cancelAnimationFrame(s.raf);
			svg.remove();
		}
	};
}
