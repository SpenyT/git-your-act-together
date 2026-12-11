<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { afterNavigate, goto, onNavigate, preloadCode } from '$app/navigation';
	import LanguagePicker from '#lib/components/LanguagePicker.svelte';
	import { page } from '$app/state';
	import { data } from '#lib/state/data.svelte.js';
	import { localDate } from '#lib/date.js';
	import { vault } from '#lib/state/vault.svelte.js';
	import VaultGate from '#lib/components/VaultGate.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { redoLast, ui, undoLast } from '#lib/state/ui.svelte.js';
	import { GO_MS, MOD, goTo, keyOff, typing } from '#lib/shortcuts.js';
	import { escapeTip } from '#lib/tooltip.js';
	import Shortcuts from '#lib/components/Shortcuts.svelte';
	import type { Component } from 'svelte';
	import { theme, toggleTheme } from '#lib/state/theme.svelte.js';
	import AddItemDialog from '#lib/components/AddItemDialog.svelte';
	import LabelDialog from '#lib/components/LabelDialog.svelte';
	import ProjectDialog from '#lib/components/ProjectDialog.svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import SubNav from '#lib/components/SubNav.svelte';
	import { subslide, subslideNav } from '#lib/subslide.js';
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import { clock, elapsed, expire, phaseMs, remaining } from '#lib/timer.js';
	import { ring } from '#lib/sound.js';

	let { children, data: pageData } = $props();
	const email = $derived(pageData.session?.user.email ?? '');

	// The encryption question (first sign-in) or unlock screen covers the app until it's answered.
	// It stays up through setup, which shows the recovery key after the vault already counts as unlocked.
	let showGate = $state(vault.gated);
	$effect(() => {
		if (vault.gated) showGate = true;
	});
	// The load hands back the slow start-up as a promise (see +layout.ts): another device may have ended
	// this session, or the data couldn't be fetched.
	let failed = $state(false);
	$effect(() => {
		pageData.ready.then(
			(ok: boolean) => {
				if (!ok) void goto('/login?revoked');
			},
			() => (failed = true)
		);
	});
	async function ready() {
		showGate = false;
		await data.start(pageData.session.user.id);
	}

	async function signOut() {
		await data.signOut();
		goto('/login');
	}

	// `phone: false`: left out of the phone tab bar (Import is also reachable from the add sheet).
	const NAV: { href: string; label: () => string; icon: IconName; phone?: false }[] = [
		{ href: '/', label: m.nav_today, icon: 'today' },
		{ href: '/study', label: m.nav_timer, icon: 'timer' },
		{ href: '/calendar', label: m.nav_calendar, icon: 'calendar' },
		{ href: '/timeline', label: m.nav_timeline, icon: 'timeline' },
		{ href: '/board', label: m.nav_board, icon: 'board', phone: false },
		{ href: '/import', label: m.nav_import, icon: 'import', phone: false },
		{ href: '/organize', label: m.nav_organize, icon: 'organize', phone: false },
		{ href: '/settings', label: m.nav_settings, icon: 'settings' }
	];
	// Under Settings while it is open: each group jumps to its first card.
	const SETTINGS_SUB = [
		{ hash: 'set-hours', label: m.set_group_schedule },
		{ hash: 'set-vault', label: m.set_group_privacy },
		{ hash: 'set-apps', label: m.set_apps_title },
		{ hash: 'set-export', label: m.set_group_data },
		{ hash: 'set-account', label: m.set_account }
	];
	const link = (s: { hash: string; label: () => string }) => ({ href: `/settings#${s.hash}`, label: s.label(), current: ui.settingsAt === s.hash });
	// A project's own page (/organize/projects/math-221) keeps Projects lit; New project lights only itself.
	const orgCurrent = (href: string) => {
		const at = page.url.pathname;
		return at === href || (at.startsWith(`${href}/`) && !ORGANIZE_SUB.some((o) => o.href === at));
	};
	// Under Organize while it is open: one page per kind of thing you manage.
	const ORGANIZE_SUB = [
		{ href: '/organize/projects', label: m.projects_title, icon: 'folder' as const },
		{ href: '/organize/labels', label: m.labels_title, icon: 'tag' as const },
		// a plain click opens the form as a modal over the page; a new tab (or no script) gets the full page
		{ href: '/organize/projects/new', label: m.proj_new, icon: 'plus' as const, onclick: (e: MouseEvent) => !(e.ctrlKey || e.metaKey || e.shiftKey || e.button) && (e.preventDefault(), (ui.project = {})) }
	];
	// Under Board while it is open: My board and the Backlog are separate pages of one tab.
	const BOARD_SUB = [
		{ view: '', label: m.board_mine },
		{ view: 'backlog', label: m.board_backlog }
	];
	const boardHref = (view: string) => {
		const q = new URLSearchParams(page.url.search);
		if (view) q.set('view', view);
		else q.delete('view');
		return '/board' + (q.size ? `?${q}` : '');
	};
	// Where the nav shows we are: the page being opened, from the click on. The page itself comes with the navigation's
	// own commit, after it has been built (100-250 ms on a busy account), and the nav only changed with it: no sign of the click until then.
	let going = $state<string | null>(null);
	const at = $derived(going ?? page.url.pathname);
	const current = (href: string) => (href === '/organize' ? at.startsWith('/organize') : at === href);
	onNavigate((nav) => {
		if (nav.to && nav.to.url.pathname !== nav.from?.url.pathname) going = nav.to.url.pathname;
	});
	afterNavigate(() => (going = null));
	// Keep the project filter when moving between Today and Timeline (the Board's own view stays on the Board).
	const withFilter = (href: string) => {
		if (!['/', '/calendar', '/timeline'].includes(href)) return href;
		const q = new URLSearchParams(page.url.search);
		q.delete('view');
		return q.size ? `${href}?${q}` : href;
	};

	// The study timer runs here, so it rings and moves on to the break from any page.
	$effect(() => {
		if (!data.study.started_at) return;
		const tick = () => {
			ui.now = Date.now();
			const late = ui.now - (Date.parse(data.study.started_at ?? '') + phaseMs(data.study) - data.study.elapsed_ms);
			const step = expire(data.study, ui.now);
			if (!step) return;
			data.setStudy(step);
			if (late < 60_000) ring(data.study.sound); // not for a run that ended while this tab was closed
		};
		tick();
		const id = setInterval(tick, 1000);
		return () => clearInterval(id);
	});
	// Time on the running timer, for the nav.
	const running = $derived.by(() => {
		const s = data.study;
		if (!s.started_at) return '';
		const ms = s.count_up || phaseMs(s) === Infinity ? elapsed(s, ui.now) : remaining(s, ui.now);
		return clock(ms);
	});

	// Once the app has started (data in, first page drawn, the browser idle), every tab's code is fetched in the
	// background, so a first visit to a tab doesn't wait on the network. Not sooner: it would compete with start-up.
	$effect(() => {
		if (!data.loaded) return;
		// route ids, not paths (a path silently preloads nothing); typed, so a renamed route fails the check
		const ids = ['/(app)/study', '/(app)/calendar', '/(app)/timeline', '/(app)/board', '/(app)/import', '/(app)/organize/projects', '/(app)/organize/labels', '/(app)/settings'] as const;
		const go = () => ids.forEach((id) => void preloadCode(id));
		if (typeof requestIdleCallback === 'undefined') {
			const t = setTimeout(go, 1000);
			return () => clearTimeout(t);
		}
		const id = requestIdleCallback(go, { timeout: 3000 });
		return () => cancelIdleCallback(id);
	});

	// A tab left open over midnight moves to the new day (once a minute: a single timer for midnight would be late after
	// the computer sleeps, and wrong on a clock change).
	$effect(() => {
		const id = setInterval(() => {
			const day = localDate();
			if (day !== data.today) data.today = day;
		}, 60_000);
		return () => clearInterval(id);
	});

	// Entrance motion belongs to the first screen of the session only.
	$effect(() => {
		const t = setTimeout(() => (ui.intro = false), 1600);
		return () => clearTimeout(t);
	});

	// The search box is loaded the first time it is asked for, so it costs nothing until then.
	let Search = $state<Component>();
	$effect(() => {
		if (ui.search && !Search) void import('#lib/components/Search.svelte').then((m) => (Search = m.default));
	});

	// Keyboard: N adds an item, C or / goes to the commit bar, "G" then a letter goes to a page, ? lists
	// them all, Ctrl+Z / Ctrl+Y undo and redo. None of it applies while typing (the field has its own
	// Ctrl+Z) or under a dialog.
	let goUntil = 0;
	function onkeydown(e: KeyboardEvent) {
		if (escapeTip(e)) return; // Esc belongs to an open tooltip first
		// Ctrl+K opens the search from anywhere, a text field included (it means nothing there)
		if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k' && !(e.target as Element).closest?.('dialog')) {
			e.preventDefault();
			ui.search = true;
			return;
		}
		// holding Shift for a capital letter is not a key press of its own: it must not end a pending G
		if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'AltGraph'].includes(e.key)) return;
		// (a menu that is open owns its keys: arrows walk it, letters jump to an option, Esc closes it)
		if (e.defaultPrevented || e.isComposing || typing(e.target) || (e.target as Element).closest?.('dialog, [role="listbox"]')) return;
		const key = e.key.toLowerCase();
		if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'z' || key === 'y')) {
			e.preventDefault();
			if (key === 'y' || e.shiftKey) redoLast();
			else undoLast();
			return;
		}
		if (e.ctrlKey || e.metaKey || e.altKey || keyOff(e)) return; // one-key shortcuts can be turned off in Settings
		const going = Date.now() < goUntil;
		goUntil = 0;
		if (going) {
			const href = goTo(e.key);
			if (!href) return;
			e.preventDefault();
			goto(withFilter(href));
		} else if (key === 'g') goUntil = Date.now() + GO_MS;
		else if (key === 'n') ui.adding = true;
		else if (key === 'c' || e.key === '/') ui.focusCommit = true;
		else if (e.key === '?') ui.keys = true;
		else if (key === 'e' && page.url.pathname === '/') ui.layoutEdit = !ui.layoutEdit;
		else return;
		if (!going) e.preventDefault();
		if (ui.focusCommit && page.url.pathname !== '/') goto(withFilter('/'));
	}
</script>

<svelte:head>
	<!-- open the connection to Supabase while the app's code loads, before the first query -->
	<link rel="preconnect" href={import.meta.env.VITE_SUPABASE_URL} crossorigin="" />
</svelte:head>

<svelte:window {onkeydown} />
<!-- a tab coming back from the background may have missed changes while it slept -->
<svelte:document onvisibilitychange={() => document.visibilityState === 'visible' && data.refresh()} />

{#snippet brand()}
	<a href="/" class="brand">
		<svg class="mark" viewBox="0 0 24 24" aria-hidden="true">
			<rect width="24" height="24" rx="7" />
			<path d="M6.5 12.5l3.5 3.5 7.5-8" />
		</svg>
		<span>{m.common_app_name()}</span>
		<!-- the last visit's data shows until the server's comes (main is aria-busy meanwhile) -->
		{#if data.updating}<span class="updating" aria-hidden="true">{m.nav_updating()}</span>{/if}
	</a>
{/snippet}

{#snippet themeIcon()}
	<Icon name={theme.current === 'dark' ? 'sun' : 'moon'} size={16} />
{/snippet}

{#if showGate}<VaultGate onready={ready} />{/if}

<div class="shell" inert={showGate}>
	<aside class="side" aria-label={m.nav_app()}>
		{@render brand()}
		<button class="btn btn-ghost find-wide" onclick={() => (ui.search = true)}>
			<Icon name="search" size={16} />{m.search_open()}<kbd>{MOD} K</kbd>
		</button>
		<button class="btn btn-primary add-wide" onclick={() => (ui.adding = true)}>
			<Icon name="plus" size={16} />{m.nav_new_item()}<kbd>N</kbd>
		</button>
		<nav aria-label={m.nav_main()} use:subslideNav>
			{#each NAV as n (n.href)}
				<a href={withFilter(n.href)} aria-current={current(n.href) ? 'page' : undefined}>
					<Icon name={n.icon} />{n.label()}
					{#if n.href === '/study' && running}<span class="live num">{running}</span>{/if}
				</a>
				{#if n.href === '/board' && current('/board')}
					<div class="subwrap" use:subslide>
						<SubNav items={BOARD_SUB.map((s) => ({ href: boardHref(s.view), label: s.label(), current: (page.url.searchParams.get('view') ?? '') === s.view }))} />
					</div>
				{/if}
				{#if n.href === '/organize' && current('/organize')}
					<div class="subwrap" use:subslide>
						<SubNav items={ORGANIZE_SUB.map((s) => ({ href: s.href, label: s.label(), icon: s.icon, onclick: 'onclick' in s ? s.onclick : undefined, current: orgCurrent(s.href) }))} />
					</div>
				{/if}
				{#if n.href === '/settings' && current('/settings')}
					<div class="subwrap" use:subslide>
						<SubNav items={SETTINGS_SUB.map(link)} />
					</div>
				{/if}
			{/each}
		</nav>
		<button class="btn btn-ghost account-row" popovertarget="account">
			<Icon name="user" size={16} /><span class="who">{email || m.nav_account()}</span>
		</button>
	</aside>

	<header class="top">
		{@render brand()}
		<button class="btn btn-ghost icon-btn" aria-label={m.search_open()} onclick={() => (ui.search = true)}><Icon name="search" size={18} /></button>
		<button class="btn btn-ghost icon-btn" aria-label={m.nav_account()} popovertarget="account"><Icon name="user" size={18} /></button>
		<button class="btn btn-primary" onclick={() => (ui.adding = true)}><Icon name="plus" size={16} />{m.nav_new()}</button>
	</header>

	<main aria-busy={!data.loaded || data.updating}>
		{#if data.loaded}
			{@render children()}
		{:else if failed}
			<div class="failed" role="alert">
				<h1>{m.err_title()}</h1>
				<p>{m.err_body()}</p>
				<button class="btn btn-primary" onclick={() => location.reload()}>{m.err_reload()}</button>
			</div>
		{:else}
			<Skeleton />
		{/if}
	</main>

	<nav class="tabs" aria-label={m.nav_main()}>
		{#each NAV.filter((n) => n.phone !== false) as n (n.href)}
			<a href={withFilter(n.href)} aria-current={current(n.href) ? 'page' : undefined}>
				<Icon name={n.icon} size={20} /><span class:num={n.href === '/study' && running}>{n.href === '/study' && running ? running : n.label()}</span>
			</a>
		{/each}
	</nav>

	{#if data.error}
		<div class="toast" role="alert">
			<Icon name="alert" size={16} />
			<p>{m.nav_save_failed()}<span class="why">{data.error}</span></p>
			<button class="btn btn-ghost icon-btn" aria-label={m.common_dismiss()} onclick={() => (data.error = '')}><Icon name="x" size={16} /></button>
		</div>
	{/if}

	{#if ui.notice && !data.error}
		<div class="toast" class:notice={ui.notice.tone !== 'error'} role={ui.notice.tone === 'error' ? 'alert' : 'status'}>
			<Icon name={ui.notice.tone === 'error' ? 'alert' : 'check'} size={16} />
			<p>{ui.notice.text}</p>
			{#if ui.notice.undo || ui.notice.redo}
				<button
					class="btn btn-ghost"
					onclick={() => {
						const n = ui.notice;
						ui.notice = null;
						(n?.undo ?? n?.redo)?.();
					}}>{ui.notice.undo ? m.common_undo() : m.common_redo()}</button
				>
			{/if}
			<button class="btn btn-ghost icon-btn" aria-label={m.common_dismiss()} onclick={() => (ui.notice = null)}><Icon name="x" size={16} /></button>
		</div>
	{/if}

	<AddItemDialog />
	<LabelDialog />
	<ProjectDialog />
	<ConfirmDialog />
	<Shortcuts />
	{#if Search}<Search />{/if}

	<div id="account" class="account" popover aria-label={m.nav_account()}>
		{#if email}<p class="email">{email}</p>{/if}
		<button class="btn btn-ghost" onclick={toggleTheme}>{@render themeIcon()}{theme.current === 'dark' ? m.nav_light_mode() : m.nav_dark_mode()}</button>
		<LanguagePicker />
		<button class="btn btn-ghost" onclick={() => { document.getElementById('account')?.hidePopover(); ui.keys = true; }}><Icon name="keys" size={16} />{m.kb_title()}</button>
		<a class="btn btn-ghost" href="/settings" onclick={() => document.getElementById('account')?.hidePopover()}><Icon name="settings" size={16} />{m.nav_settings()}</a>
		<button class="btn btn-ghost" onclick={signOut}><Icon name="logout" size={16} />{m.set_sign_out()}</button>
	</div>
</div>

<style>
	/* slide() clips its box; the rail's top stub reaches 3px above the branch, so the box covers it (net layout zero)
	   and the stub slides with the rest instead of popping in at the end / out at the start */
	.subwrap {
		padding-top: 3px;
		margin-top: -3px;
		pointer-events: none;
	}
	.subwrap > :global(*) {
		pointer-events: auto;
	}
	.shell {
		min-height: 100dvh;
	}
	main {
		min-width: 0;
		padding-bottom: calc(80px + env(safe-area-inset-bottom));
	}

	.brand {
		display: inline-flex;
		align-items: center;
		gap: 9px;
		color: var(--text);
		font-weight: 600;
		font-size: 14px;
		letter-spacing: -0.015em;
		text-decoration: none;
		white-space: nowrap;
	}
	.mark {
		width: 22px;
		height: 22px;
		flex: none;
	}
	.mark rect {
		fill: var(--accent);
	}
	.mark path {
		fill: none;
		stroke: var(--on-accent);
		stroke-width: 2.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	/* phone: top bar + bottom tabs */
	.side {
		display: none;
	}
	.top {
		position: sticky;
		top: 0;
		z-index: 10;
		height: 56px;
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 0 12px 0 16px;
		background: color-mix(in srgb, var(--bg) 88%, transparent);
		backdrop-filter: saturate(1.4) blur(12px);
		border-bottom: 1px solid var(--line);
	}
	.updating {
		color: var(--faint);
		font-size: 11px;
		font-weight: 400;
		letter-spacing: 0;
	}
	.top .brand {
		margin-right: auto;
	}
	.tabs {
		position: fixed;
		inset: auto 0 0 0;
		z-index: 10;
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		padding-bottom: env(safe-area-inset-bottom);
		background: color-mix(in srgb, var(--surface) 92%, transparent);
		backdrop-filter: saturate(1.4) blur(12px);
		border-top: 1px solid var(--line);
	}
	.tabs a {
		height: 58px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 3px;
		color: var(--faint);
		font-size: 11.5px;
		font-weight: 500;
		text-decoration: none;
		transition: color 0.15s ease-out;
	}
	.tabs a[aria-current='page'] {
		color: var(--text);
	}
	.tabs a[aria-current='page'] :global(svg) {
		color: var(--accent-text);
	}

	/* account menu: a native popover, top right on phones, above the sidebar row on desktop */
	.account {
		position: fixed;
		inset: calc(56px + 6px) 12px auto auto;
		margin: 0;
		width: 240px;
		padding: 6px;
		border: 1px solid var(--line-strong);
		border-radius: 12px;
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-pop);
		flex-direction: column;
		gap: 2px;
	}
	.account:popover-open {
		display: flex;
	}
	.account .btn {
		justify-content: flex-start;
	}
	/* the language row lines up with the buttons around it (same padding, border and hover) */
	.account :global(.pick) {
		width: 100%;
		padding: 0 14px;
		border-color: transparent;
	}
	/* ...and it is not highlighted like a chosen item: the Settings look is for Settings, not this list */
	.account :global(.pick:not(.compact)) {
		background: transparent;
		color: var(--muted);
		font-weight: inherit;
	}
	.account :global(.pick:not(.compact):hover) {
		background: var(--hover);
		color: var(--text);
	}
	.account :global(.pick:hover) {
		background: var(--hover);
	}
	.email {
		margin: 4px 10px 6px;
		font-size: 12.5px;
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.who {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.live {
		margin-left: auto;
		color: var(--accent-text);
		font-size: 12.5px;
	}

	.toast {
		position: fixed;
		left: 12px;
		right: 12px;
		bottom: calc(70px + env(safe-area-inset-bottom));
		z-index: 30;
		display: flex;
		gap: 10px;
		align-items: center;
		padding: 10px 6px 10px 14px;
		border: 1px solid var(--line-strong);
		border-radius: 10px;
		background: var(--raised);
		color: var(--text);
		box-shadow: var(--shadow-pop);
		animation: toast 0.45s var(--ease-out-expo);
	}
	.toast > :global(svg) {
		color: var(--danger);
		flex: none;
	}
	.notice > :global(svg) {
		color: var(--ok);
	}
	.toast p {
		margin: 0;
		flex: 1;
		font-size: 13.5px;
	}
	.why {
		display: block;
		color: var(--muted);
		font-size: 12.5px;
	}
	@keyframes toast {
		from {
			transform: translateY(12px);
			opacity: 0;
		}
	}

	/* desktop: fixed sidebar */
	@media (min-width: 900px) {
		/* a new page fades in (desktop only: on a phone a tab change is instant). No view transition: it freezes the whole screen until the page is built. */
		main > :global(*) {
			animation: page-in 0.32s var(--ease-out-expo);
		}
		.shell {
			display: grid;
			grid-template-columns: 236px minmax(0, 1fr);
		}
		.top,
		.tabs {
			display: none;
		}
		.side {
			position: sticky;
			top: 0;
			height: 100dvh;
			display: flex;
			flex-direction: column;
			gap: 6px;
			padding: 18px 14px;
			box-sizing: border-box;
			border-right: 1px solid var(--line);
		}
		.side .brand {
			position: relative;
			padding: 2px 6px 14px;
		}
		/* the name fills the sidebar: the sign sits under it, in the brand's bottom padding, so nothing moves */
		.side .updating {
			position: absolute;
			left: 37px; /* the name's start: padding 6 + mark 22 + gap 9 */
			bottom: 1px;
			line-height: 1;
		}
		.find-wide {
			justify-content: flex-start;
			margin-bottom: 6px;
			color: var(--muted);
		}
		.find-wide kbd {
			background: color-mix(in srgb, var(--bg), var(--text) 7%);
		}
		.add-wide {
			justify-content: flex-start;
			margin-bottom: 14px;
		}
		kbd {
			margin-left: auto;
			padding: 1px 6px;
			border-radius: 4px;
			background: rgb(0 0 0 / 0.12);
			font: inherit;
			font-size: 11.5px;
			font-weight: 600;
		}
		.side nav {
			display: flex;
			flex-direction: column;
			gap: 2px;
		}
		.side nav a {
			height: 34px;
			display: flex;
			align-items: center;
			gap: 10px;
			padding: 0 10px;
			border-radius: 8px;
			color: var(--muted);
			font-weight: 500;
			text-decoration: none;
			transition:
				background-color 0.15s ease-out,
				color 0.15s ease-out;
		}
		.side nav a:hover {
			background: var(--hover);
			color: var(--text);
		}
		.side nav a[aria-current='page'] {
			background: var(--raised);
			color: var(--text);
		}
		.side nav a[aria-current='page'] :global(svg) {
			color: var(--accent-text);
		}
		.account-row {
			margin-top: auto;
			justify-content: flex-start;
		}
		.account {
			inset: auto auto 64px 14px;
			width: 208px;
		}
		main {
			padding-bottom: 48px;
		}
		.toast {
			left: auto;
			right: 24px;
			bottom: 24px;
			max-width: 420px;
		}
	}
	/* the data could not load: one calm block, centred in the page, with the way out under it */
	.failed {
		display: grid;
		justify-items: start;
		gap: 10px;
		max-width: 400px;
		margin: 18vh auto 0;
		padding: 0 16px;
	}
	.failed h1 {
		margin: 0;
		font-size: 24px;
		font-weight: 650;
		letter-spacing: -0.02em;
	}
	.failed p {
		margin: 0 0 8px;
		color: var(--muted);
		line-height: 1.5;
	}
</style>
