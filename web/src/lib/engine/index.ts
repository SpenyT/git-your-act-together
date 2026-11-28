// Typed wrapper over the Rust/WASM engine (built by `npm run build:wasm` into ./pkg).
import init, { plan as wasmPlan, validate_import } from './pkg/engine.js';

export type Kind = 'exam' | 'assignment' | 'reading' | 'project' | 'other';

export interface PlanInput {
	/** Local "YYYY-MM-DD" */
	today: string;
	/** Minutes available per weekday, index 0 = Sunday */
	weekly: number[];
	overrides?: Record<string, number>;
	items: { id: string; due: string; remaining: number; difficulty: number; kind: Kind }[];
	pins?: { item_id: string; date: string; minutes: number }[];
}

export interface Plan {
	days: {
		date: string;
		capacity: number;
		used: number;
		chunks: { item_id: string; minutes: number; pinned: boolean }[];
	}[];
	overloaded: { item_id: string; minutes: number }[];
}

export interface ImportResult {
	courses: {
		code: string;
		name: string;
		items: {
			kind: Kind;
			title: string;
			due: string;
			est_minutes: number;
			difficulty: number;
			notes: string | null;
		}[];
	}[];
	errors: string[];
}

let ready: Promise<unknown> | undefined;
/** Call once before plan()/validateImport(); safe to call repeatedly. */
export const initEngine = () => (ready ??= init());

export const plan = (input: PlanInput): Plan => JSON.parse(wasmPlan(JSON.stringify(input)));
export const validateImport = (text: string): ImportResult => JSON.parse(validate_import(text));
