// Runs first on every page. A file rather than inline in app.html, so the Content-Security-Policy
// can forbid inline scripts.
(function () {
	// A bare visit to / with no saved sign-in goes straight to the landing page, before the app code
	// downloads: the app's own guard would send them there too, but only after fetching the whole
	// shell, which cost the landing page about a second. A ?code= or #token in the URL is a sign-in
	// in progress and is left to the app.
	if (location.pathname === '/' && !location.search && !location.hash) {
		try {
			// supabase-js keeps the session under sb-<project>-auth-token
			if (!Object.keys(localStorage).some(function (k) { return /^sb-.+-auth-token$/.test(k); })) {
				location.replace('/welcome');
				return;
			}
		} catch {
			// storage blocked (private window): the app's guard sends them there
		}
	}

	// Theme before first paint: the choice made on either site (a cookie shared with the docs), else
	// the one saved here, else the system setting. No flash.
	var t;
	var c = /(?:^|; )theme=(dark|light)(?:;|$)/.exec(document.cookie);
	if (c) t = c[1];
	else {
		try {
			t = localStorage.getItem('theme');
		} catch {
			// storage blocked (private window): use the system setting below
		}
	}
	if (t !== 'dark' && t !== 'light') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
	document.documentElement.dataset.theme = t;
	document.querySelector('meta[name=theme-color]').content = t === 'light' ? '#eceff3' : '#0b0c0e';
})();
