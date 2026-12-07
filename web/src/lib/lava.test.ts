import { describe, expect, it } from 'vitest';
import { merged, neck } from './lava.js';

describe('neck: the bridge between two nodes pulled apart', () => {
	it('is as thick as the maximum when they touch', () => expect(neck(0, 50, 4)).toBe(4));
	it('thins as they part', () => expect(neck(30, 50, 4)).toBeLessThan(neck(10, 50, 4)));
	it('snaps (is gone) at the reach and beyond', () => {
		expect(neck(50, 50, 4)).toBe(0);
		expect(neck(80, 50, 4)).toBe(0);
	});
});

describe('merged: nodes the dragged one takes in become one, keeping their area', () => {
	it('is the node itself when it takes in nothing', () => expect(merged([8])).toBe(8));
	it('grows by area, not by adding radii', () => {
		expect(merged([8, 8])).toBeCloseTo(8 * Math.SQRT2);
		expect(merged([8, 8])).toBeLessThan(16);
	});
	it('grows with each node it takes in', () => expect(merged([8, 8, 8])).toBeGreaterThan(merged([8, 8])));
});
