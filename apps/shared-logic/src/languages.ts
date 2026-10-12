/**
 * Language inventory + code normalization — shared (r134, issue #103).
 *
 * Before this module the monorepo spoke two locale dialects that could never
 * be cross-checked: BCP47 keys (`te-IN`, `en-US`) in SCOUTING_LOCALES and the
 * farmer scan flow, short codes (`te`, `en`) in i18next, /api/ui-strings and
 * the homegrown gateway DICTIONARY. The runtime brain for translation VALUES
 * stays where r130 put it: the ui_strings table + /api/ui-strings (layer 1).
 * This module is only the build-time constant: which languages exist, and
 * how to normalize a code from either dialect to the short form the API
 * route accepts.
 */
export const SUPPORTED_LANGUAGES = ['en', 'te', 'hi', 'ta', 'kn'] as const;

export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number];

const SHORT_BY_BCP47: Record<string, LanguageCode> = {
  'en-IN': 'en',
  'en-US': 'en',
  'en-GB': 'en',
  'te-IN': 'te',
  'hi-IN': 'hi',
  'ta-IN': 'ta',
  'kn-IN': 'kn',
};

/**
 * Normalize a locale code to a supported short code.
 * toShortCode('te-IN') === 'te'; toShortCode('te') === 'te';
 * toShortCode('fr') === null (unsupported, caller decides the fallback).
 */
export const toShortCode = (code: string): LanguageCode | null => {
  const normalized = code.trim();
  if ((SUPPORTED_LANGUAGES as readonly string[]).includes(normalized)) {
    return normalized as LanguageCode;
  }
  return SHORT_BY_BCP47[normalized] ?? null;
};
