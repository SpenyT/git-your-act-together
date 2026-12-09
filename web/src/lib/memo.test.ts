import { describe, expect, it, vi } from 'vitest';
import { memo } from './memo.js';

describe('memo', () => {
	it('makes it again only when a part of the key changed', () => {
		const make = vi.fn((n: number) => ({ n }));
		const of = memo(make);
		const a = of(['x', 1], 1);
		expect(of(['x', 1], 2)).toBe(a); // same key: the same object, so nothing that reads it reruns
		expect(make).toHaveBeenCalledTimes(1);
		const b = of(['x', 2], 3);
		expect(b).toEqual({ n: 3 });
		expect(make).toHaveBeenCalledTimes(2);
		expect(of(['x', 2, 'more'], 4)).toEqual({ n: 4 }); // a longer key is a different key
	});

	it('compares objects by identity', () => {
		const ws = {};
		const of = memo((n: number) => n);
		expect(of([ws], 1)).toBe(1);
		expect(of([ws], 2)).toBe(1);
		expect(of([{}], 3)).toBe(3);
	});
});
