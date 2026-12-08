import type { Plan } from '#lib/engine/index.js';
import type { Item } from '#lib/supabase.js';

export type Chunk = Plan['days'][number]['chunks'][number];

/** One calendar day, scoped to the projects shown. */
export type Day = {
	date: string;
	cap: number;
	used: number;
	chunks: Chunk[];
	dues: Item[];
	done: number;
	past: boolean;
};

/** A session being dragged to another day to pin it there. */
export type Drag = { itemId: string; from: string; minutes: number; pinned: boolean };

/** What the calendar views read and do; the page owns the state. */
export interface Cal {
	readonly today: string;
	readonly selected: string;
	readonly drag: Drag | null;
	day(date: string): Day;
	ink(itemId: string): string;
	title(itemId: string): string;
	code(itemId: string): string;
	exam(itemId: string): boolean;
	edit(itemId: string): void;
	/** Everything a selectable day (a cell, a mini-month day) needs: role, label, select, drop target. */
	cell(date: string): Record<string, unknown>;
	/** A day that takes a dragged session (drop target only). */
	target(date: string): Record<string, unknown>;
	/** Where a session can be dragged from (drag handlers only: the caller gives it its role and label). */
	handle(date: string, c: Chunk): Record<string, unknown>;
	/** The day's class flags while dragging: a drop target, or the one under the pointer. */
	can(date: string): boolean;
	isOver(date: string): boolean;
}
