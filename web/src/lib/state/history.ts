/** One thing the person did that Ctrl+Z can take back and Ctrl+Y can do again. */
export interface Step {
	/** Short, past tense, for the toast: "Marked X as done". */
	label: string;
	undo: () => unknown;
	redo: () => unknown;
}

/** How many steps are kept: plenty to walk back through a session, small enough to forget the rest. */
const MAX = 50;

let past: Step[] = [];
let future: Step[] = [];

/** A new thing was done: it can be undone, and what was undone before it can no longer be redone. */
export function record(step: Step) {
	past.push(step);
	if (past.length > MAX) past.shift();
	future = [];
}

/** Take back the latest step, or nothing when there is none. Returns it so the caller can say what happened. */
export function undo(): Step | undefined {
	const step = past.pop();
	if (!step) return;
	future.push(step);
	void step.undo();
	return step;
}

/** Do the latest undone step again. */
export function redo(): Step | undefined {
	const step = future.pop();
	if (!step) return;
	past.push(step);
	void step.redo();
	return step;
}

/** Forget everything, when the data underneath is gone (signing out). */
export function forget() {
	past = [];
	future = [];
}

export const canUndo = () => past.length > 0;
export const canRedo = () => future.length > 0;
