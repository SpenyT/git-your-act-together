import type { MusicProvider } from './types.js';
import { youtube } from './youtube.js';

export type { Collection, MusicProvider } from './types.js';
export { MusicError } from './types.js';

/** Every service the person can connect, in the order shown. A new one is one file and one line here. */
export const PROVIDERS: MusicProvider[] = [youtube];
