// Which calendar addresses the fetch-ics function will fetch. Pure, so it can be unit-tested
// outside Deno. The function fetches on the user's behalf, so private and local network
// addresses are refused (no reaching into the server's own network).

/** Normalize and check a calendar URL. Returns the https URL to fetch, or a reason it's refused. */
export function checkCalendarUrl(input: string): { ok: true; url: URL } | { ok: false; reason: string } {
	let raw = input.trim();
	if (/^webcals?:\/\//i.test(raw)) raw = raw.replace(/^webcals?:/i, 'https:'); // Apple/Google "webcal://" links
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return { ok: false, reason: "That isn't a web address." };
	}
	if (url.protocol !== 'https:') return { ok: false, reason: 'The address must start with https://.' };
	if (url.username || url.password) return { ok: false, reason: 'Addresses with a username or password are not supported.' };
	if (url.port && url.port !== '443') return { ok: false, reason: 'Only standard https addresses are supported.' };
	const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
	if (isPrivateHost(host)) return { ok: false, reason: 'That address points at a private network.' };
	return { ok: true, url };
}

function isPrivateHost(host: string): boolean {
	if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
	if (!host.includes('.') && !host.includes(':')) return true; // single-label names resolve inside the network
	return isPrivateIp(host);
}

/** True for an IP in a private, local or reserved range. Used for literals and for what a hostname resolves to. */
export function isPrivateIp(ip: string): boolean {
	const host = ip.toLowerCase();
	// IPv4 literal
	const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
	if (v4) {
		const [a, b] = [Number(v4[1]), Number(v4[2])];
		return (
			a === 0 ||
			a === 10 ||
			a === 127 ||
			(a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
			(a === 169 && b === 254) || // link-local, cloud metadata
			(a === 172 && b >= 16 && b <= 31) ||
			(a === 192 && b === 168) ||
			a >= 224
		);
	}
	// IPv6 literal
	if (host.includes(':')) {
		return (
			host === '::' ||
			host === '::1' ||
			/^f[cd]/.test(host) || // unique local
			/^fe[89ab]/.test(host) || // link-local
			/^ff/.test(host) || // multicast
			host.startsWith('::ffff:') || // IPv4-mapped
			host.startsWith('64:ff9b:') // NAT64, can wrap a private IPv4
		);
	}
	return false;
}
