// Passkeys as a way to unlock the vault: WebAuthn's PRF extension gives a secret that only that
// passkey can produce (see wrapForPasskey in vault.ts). Challenges are random and local, because the
// passkey only derives a secret here: signing in stays with Google or the email link.

import { fromB64u, prfSalt, toB64u } from './vault.js';

type Bytes = Uint8Array<ArrayBuffer>;
type PrfResult = { results?: { first?: ArrayBuffer }; enabled?: boolean };

const prfOf = (cred: PublicKeyCredential) => (cred.getClientExtensionResults() as { prf?: PrfResult }).prf;
const challenge = () => crypto.getRandomValues(new Uint8Array(32));

export const passkeysSupported = () => typeof PublicKeyCredential !== 'undefined' && !!navigator.credentials;

async function get(userId: string, credentialId?: string): Promise<{ credentialId: string; prf: Bytes }> {
	const cred = (await navigator.credentials.get({
		publicKey: {
			challenge: challenge(),
			rpId: location.hostname,
			userVerification: 'required',
			// empty: discoverable, so synced passkeys and a phone over QR both show
			allowCredentials: credentialId ? [{ type: 'public-key', id: fromB64u(credentialId) }] : [],
			extensions: { prf: { eval: { first: await prfSalt(userId) } } } as AuthenticationExtensionsClientInputs
		}
	})) as PublicKeyCredential | null;
	const first = cred && prfOf(cred)?.results?.first;
	if (!cred || !first) throw new Error("This passkey can't unlock encryption");
	return { credentialId: toB64u(new Uint8Array(cred.rawId)), prf: new Uint8Array(first) };
}

/** Unlocks with whichever passkey the user picks. Throws if they cancel or it has no PRF. */
export const getPrf = (userId: string) => get(userId);

/** Makes a passkey and returns its id and PRF output. Throws "This passkey can't unlock encryption" without PRF. */
export async function createPasskey(userId: string, email: string): Promise<{ credentialId: string; prf: Bytes }> {
	const cred = (await navigator.credentials.create({
		publicKey: {
			challenge: challenge(),
			rp: { id: location.hostname, name: 'Git Your Act Together' },
			user: { id: new TextEncoder().encode(userId), name: email, displayName: email },
			pubKeyCredParams: [
				{ type: 'public-key', alg: -7 },
				{ type: 'public-key', alg: -257 }
			],
			authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
			extensions: { prf: { eval: { first: await prfSalt(userId) } } } as AuthenticationExtensionsClientInputs
		}
	})) as PublicKeyCredential | null;
	if (!cred) throw new Error("This passkey can't unlock encryption");
	const prf = prfOf(cred);
	if (prf?.results?.first) return { credentialId: toB64u(new Uint8Array(cred.rawId)), prf: new Uint8Array(prf.results.first) };
	if (prf?.enabled === false) throw new Error("This passkey can't unlock encryption");
	// some authenticators only give the PRF output on a sign-in, not on creation
	return get(userId, toB64u(new Uint8Array(cred.rawId)));
}
