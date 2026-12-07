import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createTip, dismissTip } from './tooltip.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
	dismissTip();
	vi.useRealTimers();
});

const make = () => {
	const log: boolean[] = [];
	const tip = createTip((o) => log.push(o), 100);
	return { tip, log, open: () => log.at(-1) === true };
};

test('hover opens it, and leaving closes it only after the grace time', () => {
	const { tip, open } = make();
	tip.enterTrigger();
	expect(open()).toBe(true);
	tip.leaveTrigger();
	expect(open()).toBe(true);
	vi.advanceTimersByTime(100);
	expect(open()).toBe(false);
});

test('hoverable: moving from the trigger onto the tip keeps it open, with no timeout while it stays', () => {
	const { tip, open } = make();
	tip.enterTrigger();
	tip.leaveTrigger();
	tip.enterTip();
	vi.advanceTimersByTime(60_000);
	expect(open()).toBe(true);
	tip.leaveTip();
	vi.advanceTimersByTime(100);
	expect(open()).toBe(false);
});

test('focus opens it and stays while focused, even with the pointer gone', () => {
	const { tip, open } = make();
	tip.focus();
	tip.enterTrigger();
	tip.leaveTrigger();
	vi.advanceTimersByTime(1000);
	expect(open()).toBe(true);
	tip.blur();
	vi.advanceTimersByTime(100);
	expect(open()).toBe(false);
});

test('dismissible: Esc hides it at once while the pointer and focus stay, and a new hover shows it again', () => {
	const { tip, open } = make();
	tip.enterTrigger();
	tip.focus();
	expect(tip.escape()).toBe(true);
	expect(open()).toBe(false);
	expect(tip.escape()).toBe(false); // nothing left to dismiss, so the key goes on to the page
	tip.leaveTrigger();
	vi.advanceTimersByTime(100);
	tip.enterTrigger();
	expect(open()).toBe(true);
});

test('a tap pins it for touch until a tap elsewhere', () => {
	const { tip, open } = make();
	tip.tap();
	expect(open()).toBe(true);
	vi.advanceTimersByTime(60_000);
	expect(open()).toBe(true);
	tip.outside();
	expect(open()).toBe(false);
});

test('a tip whose trigger goes away is released, so the next Esc is not spent on it', () => {
	const { tip, open } = make();
	tip.enterTrigger();
	expect(open()).toBe(true);
	tip.close();
	expect(open()).toBe(false);
	expect(dismissTip()).toBe(false);
});

test('only one is open at a time, and dismissTip() closes the open one and says so', () => {
	const a = make();
	const b = make();
	a.tip.enterTrigger();
	b.tip.enterTrigger();
	expect(a.open()).toBe(false);
	expect(b.open()).toBe(true);
	expect(dismissTip()).toBe(true);
	expect(b.open()).toBe(false);
	expect(dismissTip()).toBe(false);
});
