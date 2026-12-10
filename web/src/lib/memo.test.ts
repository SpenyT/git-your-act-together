import { describe, expect, it, vi } from 'vitest';
import { fromServer, memo, same } from './memo.js';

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

describe('fromServer', () => {
	const box = <T>(v: T) => {
		const b = { v, sets: 0 };
		return { b, get: () => b.v, set: (x: T) => ((b.v = x), b.sets++) };
	};

	it('keeps what the state holds when the server sent the same rows again', () => {
		const put = fromServer();
		const { b, get, set } = box<{ id: string }[]>([]);
		put('t', [{ id: 'a' }], get, set);
		const first = b.v;
		put('t', [{ id: 'a' }], get, set); // a new array with the same data
		expect(b.v).toBe(first); // the same object: nothing that reads it reruns
		expect(b.sets).toBe(1);
	});

	it('takes new rows', () => {
		const put = fromServer();
		const { b, get, set } = box<{ id: string }[]>([]);
		put('t', [{ id: 'a' }], get, set);
		put('t', [{ id: 'b' }], get, set);
		expect(b.v).toEqual([{ id: 'b' }]);
	});

	it('takes the server rows when the state was changed here since', () => {
		const put = fromServer();
		const { b, get, set } = box<{ id: string }[]>([]);
		put('t', [{ id: 'a' }], get, set);
		b.v = [{ id: 'local' }]; // an edit here (or one that failed to save): the server's rows are the truth
		put('t', [{ id: 'a' }], get, set);
		expect(b.v).toEqual([{ id: 'a' }]);
	});

	it('tells keys apart', () => {
		const put = fromServer();
		const x = box<number[]>([]);
		const y = box<number[]>([]);
		put('x', [1], x.get, x.set);
		put('y', [1], y.get, y.set);
		expect(y.b.sets).toBe(1);
	});
});

describe('same', () => {
	it('compares JSON data all the way down', () => {
		expect(same([{ a: 1, b: [null, 'x'] }], [{ a: 1, b: [null, 'x'] }])).toBe(true);
		expect(same([{ a: 1 }], [{ a: 2 }])).toBe(false);
		expect(same([{ a: 1 }], [{ a: 1, b: 2 }])).toBe(false);
		expect(same({ a: [] }, { a: {} })).toBe(false);
		expect(same(null, {})).toBe(false);
		expect(same([1, 2], [1])).toBe(false);
	});
});
