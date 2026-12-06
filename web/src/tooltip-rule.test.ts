import { expect, test } from 'vitest';
import { tooltipProblems } from '../../scripts/tooltip-rule.mjs';

// The guard rule (scripts/guard.mjs, in CI and the Stop hook): hints go through <Tooltip>, never a native title.
const svelte = (body: string) => `<script lang="ts"></script>\n${body}\n`;

test('a native title on an HTML element is a problem, on one line or across several', () => {
	expect(tooltipProblems('web/src/lib/components/A.svelte', svelte('<button class="x" title={m.a()}>go</button>'))).toHaveLength(1);
	expect(tooltipProblems('web/src/lib/components/A.svelte', svelte('<span\n\tclass="x"\n\ttitle="Hello"\n>go</span>'))).toHaveLength(1);
	expect(tooltipProblems('web/src/lib/components/A.svelte', svelte('<a href="/x" onclick={() => go({ a: { b: 1 } })} title={m.a({ b: `${c}` })}>x</a>'))).toHaveLength(1);
});

test('a component prop named title is not a hint', () => {
	expect(tooltipProblems('web/src/routes/a/+page.svelte', svelte('<FormSheet title={m.a()} ok={true}>x</FormSheet>'))).toEqual([]);
	expect(tooltipProblems('web/src/routes/a/+page.svelte', svelte('<SettingRow title="x" hint="y" />'))).toEqual([]);
	expect(tooltipProblems('web/src/routes/a/+page.svelte', svelte('<h1>{title}</h1>'))).toEqual([]);
});

test('a hand-made tooltip is a problem, the shared component is the only one', () => {
	expect(tooltipProblems('web/src/lib/components/B.svelte', svelte('<div role="tooltip">x</div>'))).toHaveLength(1);
	expect(tooltipProblems('web/src/lib/components/Tooltip.svelte', svelte('<div role="tooltip">x</div>'))).toEqual([]);
});

test('an allowlisted file is skipped, and only where the entry names a reason', () => {
	const body = svelte('<button title="x">x</button>');
	expect(tooltipProblems('web/src/routes/a/+page.svelte', body, { 'web/src/routes/a/+page.svelte': 'a reason' })).toEqual([]);
	expect(tooltipProblems('web/src/routes/a/+page.svelte', body, {})).toHaveLength(1);
});

test('only .svelte files under web/src are looked at', () => {
	expect(tooltipProblems('web/e2e/a.ts', '<button title="x">')).toEqual([]);
	expect(tooltipProblems('docs/a.md', '<button title="x">')).toEqual([]);
});
