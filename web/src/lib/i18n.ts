// The one place the app touches locale plumbing. Messages themselves come from `m` in
// '#lib/paraglide/messages.js' (generated from messages/{locale}.json; run `npm run i18n`).
import { getLocale, locales, setLocale, type Locale } from './paraglide/runtime.js';

export { getLocale, locales, setLocale, type Locale };

/** A locale's name in its own language ("English", "Français"), for the language picker. */
export function nativeName(locale: Locale): string {
	const name = new Intl.DisplayNames([locale], { type: 'language' }).of(locale) ?? locale;
	return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
}

/** Keeps <html lang> in step with the app's language (screen readers, hyphenation, spellcheck). */
export function syncDocumentLang(): void {
	if (typeof document !== 'undefined') document.documentElement.lang = getLocale();
}

/** 14 → "14%" in English, "14 %" in French. */
export const fmtPercent = (n: number): string =>
	new Intl.NumberFormat(getLocale(), { style: 'percent', maximumFractionDigits: 0 }).format(n / 100);

/** "lundi" → "Lundi": for labels that stand alone (French weekday and month names are lowercase). */
export const capitalize = (s: string): string => s.charAt(0).toLocaleUpperCase(getLocale()) + s.slice(1);
