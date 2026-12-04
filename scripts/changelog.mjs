// Release notes from Conventional Commit subjects, no dependencies.
//   node scripts/changelog.mjs next          version + release-notes.md for the commits since the last v* tag
//   node scripts/changelog.mjs page <dir>    changelog.md (en) and fr/changelog.md for the docs site, every tag
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const SUBJECT = /^(\w+)(?:\(([^)]*)\))?(!)?: (.+)$/;
/** Order shown; commit types not listed here (ci, chore, test, refactor, style, docs) stay hidden. */
const GROUPS = ['breaking', 'feat', 'fix', 'perf'];
const TYPE_GROUP = { feat: 'feat', fix: 'fix', perf: 'perf' };

export const groupLabels = {
	en: { breaking: 'Breaking changes', feat: 'Added', fix: 'Fixed', perf: 'Improved' },
	fr: { breaking: 'Changements majeurs', feat: 'Ajouts', fix: 'Corrections', perf: 'Améliorations' }
};
const TEXT = {
	en: { maintenance: 'Maintenance and internal improvements.', first: 'First release.' },
	fr: { maintenance: 'Maintenance et améliorations internes.', first: 'Première version.' }
};

/** A commit subject as {type, scope, text, breaking}; null for merges, reverts and free-form subjects. */
export function parse(subject) {
	const m = SUBJECT.exec(subject.trim());
	if (!m) return null;
	return { type: m[1], scope: m[2] ?? '', text: m[4].replace(/\s*\(#\d+\)$/, ''), breaking: Boolean(m[3]) };
}

/** Next version (no "v") from the last one: before 1.0 a breaking change or a feat bumps minor. */
export function nextVersion(last, commits) {
	if (!last) return '0.1.0';
	const [major, minor, patch] = last.split('.').map(Number);
	const breaking = commits.some((c) => c.breaking);
	const feat = commits.some((c) => c.type === 'feat');
	if (breaking && major >= 1) return `${major + 1}.0.0`;
	if (breaking || feat) return `${major}.${minor + 1}.0`;
	return `${major}.${minor}.${patch + 1}`;
}

/** Markdown for one release: the visible commits grouped under their headings. */
export function notes(commits, lang = 'en') {
	const by = Object.fromEntries(GROUPS.map((g) => [g, []]));
	for (const c of commits) {
		const g = c.breaking ? 'breaking' : TYPE_GROUP[c.type];
		if (g) by[g].push(c.scope ? `- **${c.scope}:** ${c.text}` : `- ${c.text}`);
	}
	const out = GROUPS.filter((g) => by[g].length).map((g) => `### ${groupLabels[lang][g]}\n${by[g].join('\n')}\n`);
	return out.length ? out.join('\n') : `${TEXT[lang].maintenance}\n`;
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const tags = () => git('tag', '--list', 'v*', '--sort=-v:refname').split('\n').filter(Boolean);
const commitsBetween = (from, to) =>
	git('log', '--no-merges', '--format=%s', from ? `${from}..${to}` : to)
		.split('\n')
		.map(parse)
		.filter(Boolean);

function next() {
	const last = tags()[0] ?? null;
	const commits = last ? commitsBetween(last, 'HEAD') : [];
	const version = `v${nextVersion(last?.slice(1) ?? null, commits)}`;
	writeFileSync('release-notes.md', last ? notes(commits) : `${TEXT.en.first}\n`);
	if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\n`);
	console.log(version);
}

function page(dir) {
	const all = tags();
	for (const lang of ['en', 'fr']) {
		const entries = all.map((tag, i) => {
			const prev = all[i + 1];
			const body = prev ? notes(commitsBetween(prev, tag), lang) : `${TEXT[lang].first}\n`;
			return `## ${tag.slice(1)}\n\n<small>${git('log', '-1', '--format=%as', tag)}</small>\n\n${body}`;
		});
		const title = lang === 'en' ? 'Changelog' : 'Historique des versions';
		const empty = lang === 'en' ? 'No release yet.' : 'Aucune version pour le moment.';
		const file = join(dir, lang === 'en' ? '' : 'fr', 'changelog.md');
		mkdirSync(join(dir, lang === 'en' ? '' : 'fr'), { recursive: true });
		writeFileSync(file, `---\ntitle: ${title}\n---\n\n${entries.join('\n') || empty}\n`);
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const [cmd, arg] = process.argv.slice(2);
	if (cmd === 'next') next();
	else if (cmd === 'page' && arg) page(arg);
	else {
		console.error('usage: changelog.mjs next | page <dir>');
		process.exit(1);
	}
}
