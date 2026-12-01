// Runs after `vite build`. Cloudflare Pages answers a path it has no file for with the root
// index.html (the single-page fallback), and serves the nearest 404.html with a real 404 when a
// folder has one. Without this, a request for a script or stylesheet that is not deployed (yet)
// gets the home page as text/html, which the browser refuses to run and can keep in its cache.
// A 404.html in _app/ makes those requests fail plainly, while page routes keep the fallback.
import { writeFileSync } from 'node:fs';

writeFileSync(new URL('../build/_app/404.html', import.meta.url), '<!doctype html><meta charset="utf-8"><title>Not found</title>\n');
console.log('wrote build/_app/404.html');
