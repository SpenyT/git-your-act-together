import { describe, expect, it } from 'vitest';
import { elastic, firstAllowed, holdOrder, moreWaits, squeeze, waitEnd } from './timeline.js';

describe('squeeze: pulling an end node inward folds the work it passes onto its new day', () => {
	const days = [1, 2, 3, 5];
	it('the first node pulled inward takes the sessions it passes', () => {
		expect(squeeze(days, 1, 3)).toEqual([1, 2, 3]);
	});
	it('the last node pulled inward takes the sessions it passes', () => {
		expect(squeeze(days, 5, 2)).toEqual([5, 3, 2]);
	});
	it('a node in the middle moves alone', () => {
		expect(squeeze(days, 2, 4)).toEqual([2]);
	});
	it('an end node pulled outward moves alone', () => {
		expect(squeeze(days, 1, 0)).toEqual([1]);
		expect(squeeze(days, 5, 8)).toEqual([5]);
	});
	it('a route of one node moves alone', () => {
		expect(squeeze([4], 4, 6)).toEqual([4]);
	});
});

describe('waitEnd and firstAllowed: nothing may start before what it waits on ends', () => {
	it('is the latest end among the open blockers', () => {
		expect(waitEnd([3, 7, 5])).toBe(7);
	});
	it('is nothing when nothing is open', () => {
		expect(waitEnd([])).toBe(-1);
	});
	it('the first allowed day is the one after the wait ends, never before today', () => {
		expect(firstAllowed(7)).toBe(8);
		expect(firstAllowed(-1)).toBe(0);
	});
});

describe('moreWaits: how many other waits the chip counts after the first one it names', () => {
	it('says nothing when there is only one', () => expect(moreWaits(1)).toBe(''));
	it('counts the others', () => expect(moreWaits(3)).toBe('+2'));
	it('never says more than +9 (the list behind it has them all)', () => {
		expect(moreWaits(10)).toBe('+9');
		expect(moreWaits(40)).toBe('+9');
	});
});

describe('holdOrder: after a change the rows keep their places until a re-sort', () => {
	it('keeps the old order when the fresh sort differs', () => {
		expect(holdOrder(['a', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['a', 'b', 'c']);
	});
	it('drops what is gone', () => {
		expect(holdOrder(['a', 'b', 'c'], ['c', 'a'])).toEqual(['a', 'c']);
	});
	it('puts a new one after the one it follows in the fresh order', () => {
		expect(holdOrder(['a', 'b', 'c'], ['c', 'n', 'a', 'b'])).toEqual(['a', 'b', 'c', 'n']);
		expect(holdOrder(['a', 'b', 'c'], ['a', 'n', 'c', 'b'])).toEqual(['a', 'n', 'b', 'c']);
	});
	it('a new one first in the fresh order goes first', () => {
		expect(holdOrder(['a', 'b'], ['n', 'b', 'a'])).toEqual(['n', 'a', 'b']);
	});
	it('with nothing held it is the fresh order', () => {
		expect(holdOrder([], ['b', 'a'])).toEqual(['b', 'a']);
	});
});

describe('elastic: past the limit it follows the pointer less and less, up to a maximum', () => {
	it('is zero at zero', () => expect(elastic(0, 40, 0.6)).toBe(0));
	it('keeps rising', () => {
		expect(elastic(20, 40, 0.6)).toBeGreaterThan(elastic(10, 40, 0.6));
		expect(elastic(400, 40, 0.6)).toBeGreaterThan(elastic(200, 40, 0.6));
	});
	it('gets harder to pull: each extra pixel gives less than the one before', () => {
		const gain = (a: number, b: number) => elastic(b, 40, 0.6) - elastic(a, 40, 0.6);
		expect(gain(0, 10)).toBeGreaterThan(gain(10, 20));
		expect(gain(10, 20)).toBeGreaterThan(gain(100, 110));
	});
	it('never reaches the maximum', () => expect(elastic(1e6, 40, 0.6)).toBeLessThan(40));
});
