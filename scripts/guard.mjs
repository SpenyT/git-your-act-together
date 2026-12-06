// One script for the agent guardrails. Claude Code hooks call it (modes: edit, bash, stop) and CI calls
// `diff <base>`, so the same rules hold for people and for agents that run without hooks.
// Hooks pass a JSON payload on stdin; exit 2 blocks the action and shows stderr to the agent.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { tooltipProblems } from './tooltip-rule.mjs';

const BAD = [
	[/\.(skip|only|fixme)\(|\b(xit|xdescribe|fit|fdescribe)\(/, 'skipped or focused test: fix the test instead'],
	[/@ts-(ignore|nocheck)/, 'ts-ignore/ts-nocheck: use @ts-expect-error with a description, or fix the type'],
	// a directive comment only, not prose that names it
	[/(\/\/|\/\*|<!--)\s*eslint-disable(?!.*--\s*\S)/, 'eslint-disable needs a reason after " -- "'],
	[/[\u0000-\u0008\u000b\u000c\u000e-\u001f]|\u00a0|\u200b|\u200c|\u200d|\u2060|\ufeff/, 'invisible character (control, nbsp, zero-width, BOM): use a normal space or an entity']
];
const SKIP = /^(scripts\/guard\.mjs|CLAUDE\.md|.*\.md|web\/src\/invisible\.test\.ts)$/; // this file and docs name the patterns on purpose

/** Problems in a block of text, one line each. */
function scan(text, label) {
	const out = [];
	text.split('\n').forEach((line, i) => {
		for (const [re, why] of BAD) if (re.test(line)) out.push(`${label}:${i + 1}: ${why}`);
	});
	return out;
}

const run = (cmd, cwd) => spawnSync(cmd, { cwd, shell: true, encoding: 'utf8' });
/** Tooltip rule over whole files (a native title can sit on a line the diff does not show): paths are repo-relative. */
const tooltips = (root, files) => files.filter((f) => f.endsWith('.svelte') && existsSync(join(root, f))).flatMap((f) => tooltipProblems(f, readFileSync(join(root, f), 'utf8')));
const fail = (lines) => (console.error(lines.join('\n')), process.exit(2));
const payload = () => {
	try {
		return JSON.parse(readFileSync(0, 'utf8'));
	} catch {
		return {};
	}
};

const [mode, arg] = process.argv.slice(2);

if (mode === 'diff') {
	// added lines only, so old code that predates a rule is not flagged
	const d = run(`git diff -U0 --no-color ${arg ?? 'origin/main'}...HEAD`, process.cwd()).stdout ?? '';
	let file = '';
	const found = [];
	for (const line of d.split('\n')) {
		if (line.startsWith('+++ b/')) file = line.slice(6);
		else if (line.startsWith('+') && !line.startsWith('+++') && !SKIP.test(file)) found.push(...scan(line.slice(1), file));
	}
	if (found.length) fail(['Guard: a change weakens a check.', ...found]);
	const root = run('git rev-parse --show-toplevel', process.cwd()).stdout.trim();
	const names = (run(`git diff --name-only --diff-filter=AM ${arg ?? 'origin/main'}...HEAD`, root).stdout ?? '').split(/\r?\n/).filter(Boolean);
	const tips = tooltips(root, names);
	if (tips.length) fail(['Guard: hints go through <Tooltip>, not title=.', ...tips]);
}

if (mode === 'edit') {
	// PostToolUse on Edit|Write: look only at the text this edit introduced
	const { tool_input: t = {} } = payload();
	const path = String(t.file_path ?? '').replace(/\\/g, '/');
	if (![2, 1].some((n) => SKIP.test(path.split('/').slice(-n).join('/')))) {
		const found = scan(String(t.new_string ?? t.content ?? ''), path.split('/').pop());
		if (found.length) fail(['Guard: this edit weakens a check. Fix the cause instead.', ...found]);
	}
	if (path.endsWith('.svelte') && existsSync(path)) {
		const root = run('git rev-parse --show-toplevel', dirname(path)).stdout.trim();
		const tips = tooltips(root, [path.slice(root.length + 1)]);
		if (tips.length) fail(['Guard: hints go through <Tooltip>, not title=.', ...tips]);
	}
}

if (mode === 'bash') {
	// PreToolUse on Bash: no commits on the protected branches, work in a worktree off dev
	const p = payload();
	if (/\bgit\s+(-C\s+\S+\s+)?commit\b/.test(p.tool_input?.command ?? '')) {
		const b = run('git rev-parse --abbrev-ref HEAD', p.cwd).stdout?.trim();
		if (b === 'dev' || b === 'main') fail([`Guard: never commit on ${b}. Make a worktree: git worktree add .claude/worktrees/<name> -b feat/<name> origin/dev`]);
	}
}

if (mode === 'stop') {
	// Stop hook: fast gate on what changed, so a turn cannot end red. AGENT_GATE=off skips it.
	// Upper-case the drive letter: vitest fails every file when the cwd says `d:` but its own paths say `D:`.
	const upper = (p) => p.replace(/^[a-z]:/, (d) => d.toUpperCase());
	// The repo root, not the shell's folder: a command that ended in web/ would otherwise send every path below to web/web/.
	const here = upper(payload().cwd ?? process.cwd());
	const cwd = upper(run('git rev-parse --show-toplevel', here).stdout?.trim() || here);
	if (process.env.AGENT_GATE === 'off') process.exit(0);
	// In an agent worktree the work is everything since dev. Anywhere else (a checkout somebody else is using, on whatever
	// branch) only what is uncommitted counts, so the gate never blocks a turn over code it did not touch.
	const mine = cwd.replace(/\\/g, '/').includes('/.claude/worktrees/');
	const changed = [run('git status --porcelain', cwd).stdout, mine ? run('git diff --name-only origin/dev...HEAD', cwd).stdout : ''].join('\n');
	const steps = [];
	if (/(^|\s)web\//m.test(changed)) {
		const all = (run('git ls-files web/src', cwd).stdout ?? '').split(/\r?\n/).filter(Boolean);
		const tips = tooltips(cwd, all);
		if (tips.length) fail(['Gate: hints go through <Tooltip>, not title=.', ...tips]);
		if (!existsSync(`${cwd}/web/node_modules`)) fail(['Gate: web/node_modules is missing in this worktree. Run npm ci in web/.']);
		steps.push(['lint', 'npm --prefix web run lint'], ['unit tests', 'npm --prefix web test'], ['svelte-check', 'npm --prefix web run check']);
	}
	if (/(^|\s)engine\//m.test(changed)) {
		steps.push(['cargo test', 'cargo test --manifest-path engine/Cargo.toml'], ['clippy', 'cargo clippy --manifest-path engine/Cargo.toml -- -D warnings']);
	}
	for (const [name, cmd] of steps) {
		let r = run(cmd, cwd);
		// one retry: two runs in the same folder (a dev server, another session) can collide and fail every file at once
		if (r.status !== 0) r = run(cmd, cwd);
		if (r.status !== 0) {
			const all = (r.stdout ?? '') + (r.stderr ?? '');
			const log = join(tmpdir(), 'agent-gate.log'); // the hook output is cut short; the whole run is here
			writeFileSync(log, `${new Date().toISOString()}\ncwd: ${cwd}\n${cmd}\n${all}`);
			fail([`Gate: ${name} failed twice (${cmd}) in ${cwd}. Full output: ${log}`, all.split('\n').slice(-40).join('\n')]);
		}
	}
}
