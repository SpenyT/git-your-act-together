// The tooltip rule of the guard: hints use <Tooltip> (web/src/lib/components/Tooltip.svelte), never a native `title`
// (no keyboard focus, no touch, cannot be dismissed or hovered: WCAG 2.2 SC 1.4.13), and nobody makes a second kind
// of tooltip. A file is excused only by an entry, with its reason, in scripts/tooltip-allow.json.
import { readFileSync } from 'node:fs';

const allow = JSON.parse(readFileSync(new URL('./tooltip-allow.json', import.meta.url), 'utf8'));

// `{ ... }` up to three levels deep, so an attribute expression with an object or a template in it stays in one piece
const BRACES = String.raw`\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}`;
// an HTML element (lower-case tag, so a component's `title` prop is not one) with a title attribute, on any line of its tag
const NATIVE_TITLE = new RegExp(String.raw`<[a-z][\w-]*(?:[^<>{}]|${BRACES})*?\stitle=`, 'g');
const ROLE_TOOLTIP = /role=["']tooltip["']/g;
// the one popover every <Tooltip> fills in
const OWN = 'web/src/lib/components/TipHost.svelte';

/** Problems in one file, one line each; none for a file the rule does not cover or an allowlisted one. */
export function tooltipProblems(path, text, excused = allow) {
	const file = path.replaceAll('\\', '/');
	if (!file.startsWith('web/src/') || !file.endsWith('.svelte') || excused[file]) return [];
	const out = [];
	const at = (re, why) => {
		for (const m of text.matchAll(re)) out.push(`${file}:${text.slice(0, m.index).split('\n').length}: ${why}`);
	};
	at(NATIVE_TITLE, 'native title= hint: wrap the element in <Tooltip text={...}> (see docs/plans/tooltip-a11y.md), or drop it if the visible text already says it');
	if (file !== OWN) at(ROLE_TOOLTIP, 'a second kind of tooltip: use the shared <Tooltip> component');
	return out;
}
