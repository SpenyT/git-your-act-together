// Renders og.html to static/og.png (1200x630) and the mark to static/apple-touch-icon.png (180x180).
// Run from web/: node scripts/og/render.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.cwd() + '/package.json')('@playwright/test');
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const font = pathToFileURL(resolve('static/fonts/geist-latin.woff2')).href;
const html = readFileSync(resolve(here, 'og.html'), 'utf8').replace('FONT', font);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(pathToFileURL(resolve(here, 'og.html')).href);
await page.setContent(html, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: 'static/og.png' });

// iOS home screen / iMessage fallback icon: full-bleed square, iOS rounds the corners itself.
await page.setViewportSize({ width: 180, height: 180 });
await page.setContent(`<body style="margin:0;background:#c8f65d"><svg width="180" height="180" viewBox="0 0 24 24"><path d="M6.5 12.5l3.5 3.5 7.5-8" fill="none" stroke="#0b0c0e" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></body>`);
await page.screenshot({ path: 'static/apple-touch-icon.png' });
await browser.close();
