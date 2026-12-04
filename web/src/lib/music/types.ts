/**
 * A music service the person can connect to, to pick study music from their own library instead of
 * pasting a link. A provider only has to list collections (playlists, albums…) as links the player
 * already understands (`embedOf` in ../media.ts); everything else (the connect button, the list, the
 * saved choice, the player) is shared. To add a service: write a file like youtube.ts and add it to
 * PROVIDERS in index.ts.
 */
export type Collection = {
	id: string;
	title: string;
	detail?: string; // "24 videos"
	image?: string; // thumbnail address
	link: string; // what `embedOf` turns into a player
};

export interface MusicProvider {
	id: string;
	/** The service's own name, shown as is. */
	name: string;
	/** False when this build isn't set up for it (no client ID), so the UI leaves it out. */
	available: boolean;
	/** Load whatever the connect click needs ahead of time (browsers block a popup opened after an await). */
	prepare(): Promise<void>;
	/** Ask for access. Call it straight from a click, with nothing awaited before it. */
	connect(): Promise<void>;
	/** The person's collections. Call it straight from a click: it may have to ask for access again. */
	collections(): Promise<Collection[]>;
	/** Give the access back (best effort). */
	disconnect(): Promise<void>;
}

/** A provider failure with a message that is safe to show. */
export class MusicError extends Error {}
