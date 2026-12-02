import { beforeEach, describe, expect, it } from 'vitest';
import { canRedo, canUndo, forget, record, redo, undo } from './history.js';

function counter() {
	const log: string[] = [];
	const step = (label: string) => ({ label, undo: () => log.push(`undo ${label}`), redo: () => log.push(`redo ${label}`) });
	return { log, step };
}

describe('history', () => {
	beforeEach(forget);

	it('undoes the latest step first, and redoes them in the order they were undone', () => {
		const { log, step } = counter();
		record(step('a'));
		record(step('b'));
		expect(undo()?.label).toBe('b');
		expect(undo()?.label).toBe('a');
		expect(undo()).toBeUndefined();
		expect(redo()?.label).toBe('a');
		expect(redo()?.label).toBe('b');
		expect(redo()).toBeUndefined();
		expect(log).toEqual(['undo b', 'undo a', 'redo a', 'redo b']);
	});

	it('a new step after an undo ends the redo line', () => {
		const { step } = counter();
		record(step('a'));
		undo();
		expect(canRedo()).toBe(true);
		record(step('b'));
		expect(canRedo()).toBe(false);
		expect(canUndo()).toBe(true);
	});

	it('keeps only the latest 50 steps', () => {
		const { step } = counter();
		for (let i = 0; i < 60; i++) record(step(String(i)));
		let n = 0;
		while (undo()) n++;
		expect(n).toBe(50);
	});

	it('forgets everything', () => {
		const { step } = counter();
		record(step('a'));
		undo();
		forget();
		expect([canUndo(), canRedo()]).toEqual([false, false]);
	});
});
