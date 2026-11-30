// Client-only app: the engine is WASM and data comes from Supabase with the user's session.
// The public pages (welcome, privacy, terms) opt back in to prerendering so crawlers get HTML.
// The engine is not started here: it is a 300 KB download that only signed-in pages use, so the
// (app) guard starts it (see (app)/+layout.ts) and public pages never wait for it.
export const ssr = false;
export const prerender = false;
