// The docs site (docs.gityouracttogether.com) is another origin, so it can't read the app's
// localStorage. Two small cookies on the parent domain carry what it needs, and nothing else:
//   theme         dark | light, so the choice follows the user between the app and the docs
//   gyat_account  the signed-in email, only so the docs can say "Open dashboard" instead of "Sign in"
// Neither is a credential: the session itself never leaves the app. Faking the second one only
// changes a label.

const PARENT = 'gityouracttogether.com';
const YEAR = 365 * 24 * 60 * 60;

/** The Set-Cookie text; on the real site it spans every subdomain, elsewhere (localhost, previews) it stays on the host. */
export function cookieString(name: string, value: string, maxAge: number, host: string): string {
	const shared = host === PARENT || host.endsWith(`.${PARENT}`) ? `; Domain=.${PARENT}` : '';
	return `${name}=${encodeURIComponent(value)}${shared}; Path=/; SameSite=Lax; Secure; Max-Age=${maxAge}`;
}

const write = (name: string, value: string, maxAge: number) => {
	if (typeof document !== 'undefined') document.cookie = cookieString(name, value, maxAge, location.hostname);
};

export const shareTheme = (theme: 'dark' | 'light') => write('theme', theme, YEAR);

/** Signed in: the email; signed out (or account deleted): null clears it. */
export const shareAccount = (email: string | null) => (email ? write('gyat_account', email, YEAR) : write('gyat_account', '', 0));
