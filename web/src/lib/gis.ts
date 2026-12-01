// Google Identity Services: Google's own sign-in button and the Google Calendar popup.
// Loaded once, only on the pages that need it.

import { m } from './paraglide/messages.js';

/** The client ID of the app's Google OAuth client, or undefined without one (local dev, e2e). */
export const googleClientId: string | undefined = import.meta.env.VITE_GOOGLE_CLIENT_ID;

let loading: Promise<void> | undefined;

/** Loads Google's script and resolves with `window.google.accounts`. */
export function loadGis() {
	loading ??= new Promise<void>((resolve, reject) => {
		const script = document.createElement('script');
		script.src = 'https://accounts.google.com/gsi/client';
		script.onload = () => resolve();
		script.onerror = () => {
			loading = undefined; // let a later attempt retry
			script.remove();
			reject(new Error(m.login_google_unreachable()));
		};
		document.head.append(script);
	});
	// @ts-expect-error: loaded by the script above, no types installed
	return loading.then(() => window.google.accounts);
}
