import { describe, expect, it } from 'vitest';
import { neck } from './lava.js';

describe('neck: the bridge between two nodes pulled apart', () => {
	it('is as thick as the maximum when they touch', () => expect(neck(0, 50, 4)).toBe(4));
	it('thins as they part', () => expect(neck(30, 50, 4)).toBeLessThan(neck(10, 50, 4)));
	it('snaps (is gone) at the reach and beyond', () => {
		expect(neck(50, 50, 4)).toBe(0);
		expect(neck(80, 50, 4)).toBe(0);
	});
});
