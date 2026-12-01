// Theme before first paint: saved choice, else the system setting. No flash.
// A file rather than inline in app.html, so the Content-Security-Policy can forbid inline scripts.
(function () {
	var t;
	try {
		t = localStorage.getItem('theme');
	} catch {
		// storage blocked (private window): use the system setting below
	}
	if (t !== 'dark' && t !== 'light') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
	document.documentElement.dataset.theme = t;
	document.querySelector('meta[name=theme-color]').content = t === 'light' ? '#f6f7f9' : '#0b0c0e';
})();
