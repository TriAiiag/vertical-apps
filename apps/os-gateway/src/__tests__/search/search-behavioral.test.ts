/**
 * apps/os-gateway/src/__tests__/search/search-behavioral.test.ts
 *
 * R-BIO Behavioral Search Test Harness.
 * Mandated by Chair Adjudication r157 / r158.
 * Executes behavioral output-contract assertions for:
 *   1. Indic & English Tokenizer (tokenizeSearchQuery)
 *   2. Bidirectional Produce Expansion (expandSearchTerms)
 *   3. Canonical Telugu Resolution (getProduceTeluguName)
 *   4. Query bounds, floors, and symbol-stripping behavior
 */

import {
  tokenizeSearchQuery,
  expandSearchTerms,
  getProduceTeluguName,
  PRODUCE_LEXICON,
} from '@jayeone/shared-logic';

describe('R-BIO Search Behavioral Test Harness', () => {
  describe('1. Tokenizer Behavioral Output Contracts (tokenizeSearchQuery)', () => {
    it('executes and extracts Telugu tokens without Unicode corruption', () => {
      const tokens = tokenizeSearchQuery('తాజా టమాటా బుట్ట');
      expect(tokens).toContain('టమాటా');
      expect(tokens).toContain('తాజా');
      expect(tokens).toContain('బుట్ట');
    });

    it('executes and extracts English tokens with standard word boundaries', () => {
      const tokens = tokenizeSearchQuery('Fresh Country Tomato Basket');
      expect(tokens).toContain('fresh');
      expect(tokens).toContain('country');
      expect(tokens).toContain('tomato');
      expect(tokens).toContain('basket');
    });

    it('executes mixed bilingual multi-script queries correctly', () => {
      const tokens = tokenizeSearchQuery('1kg టమాటా and 2kg Onion');
      expect(tokens).toContain('టమాటా');
      expect(tokens).toContain('onion');
    });

    it('enforces token length bounds: rejects single-char tokens and caps 64-char words', () => {
      // Single characters like 'a' should be dropped (min length 2)
      const shortTokens = tokenizeSearchQuery('a b c ok tomato');
      expect(shortTokens).not.toContain('a');
      expect(shortTokens).not.toContain('b');
      expect(shortTokens).toContain('ok');
      expect(shortTokens).toContain('tomato');

      // Words over 64 chars should be dropped or clamped
      const superLongWord = 'x'.repeat(70);
      const boundedTokens = tokenizeSearchQuery(`fresh ${superLongWord} onion`);
      expect(boundedTokens).toContain('fresh');
      expect(boundedTokens).toContain('onion');
      expect(boundedTokens).not.toContain(superLongWord);
    });

    it('returns empty array when query contains only punctuation or special symbols', () => {
      const emptyOnSymbols = tokenizeSearchQuery('!@#$%^&*()_+{}[]:;"<>,.?/');
      expect(emptyOnSymbols).toEqual([]);
    });

    it('strips control characters and non-printable bytes', () => {
      const tokens = tokenizeSearchQuery('fresh\x00\x08\x1Ftomato');
      expect(tokens).toContain('fresh');
      expect(tokens).toContain('tomato');
    });
  });

  describe('2. Bidirectional Expansion & Transliteration (expandSearchTerms)', () => {
    it('expands Telugu script query "టమాటా" to include English and transliterations', () => {
      const expanded = expandSearchTerms('టమాటా');
      expect(expanded).toContain('టమాటా');
      expect(expanded).toContain('Tomato');
      expect(expanded).toContain('tamata');
      expect(expanded.length).toBeLessThanOrEqual(12);
    });

    it('expands English query "Tomato" to include Telugu canonical and variants', () => {
      const expanded = expandSearchTerms('Tomato');
      expect(expanded).toContain('Tomato');
      expect(expanded).toContain('టమాటా');
      expect(expanded.length).toBeLessThanOrEqual(12);
    });

    it('expands phonetic Latin transliteration "tamata" to canonical English and Telugu', () => {
      const expanded = expandSearchTerms('tamata');
      expect(expanded).toContain('Tomato');
      expect(expanded).toContain('టమాటా');
      expect(expanded.length).toBeLessThanOrEqual(12);
    });

    it('expands phonetic Latin transliteration "ullipaya" to Onion and Telugu', () => {
      const expanded = expandSearchTerms('ullipaya');
      expect(expanded).toContain('Onion');
      expect(expanded).toContain('ఉల్లిపాయ');
      expect(expanded.length).toBeLessThanOrEqual(12);
    });

    it('strictly caps expanded terms to 12 elements', () => {
      const expanded = expandSearchTerms('tomato onion brinjal chilli potato coriander');
      expect(expanded.length).toBeLessThanOrEqual(12);
    });
  });

  describe('3. Canonical Telugu Resolution (getProduceTeluguName)', () => {
    it('resolves core catalog produce names to authentic Telugu strings', () => {
      expect(getProduceTeluguName('Tomato')).toBe('టమాటా');
      expect(getProduceTeluguName('Onion')).toBe('ఉల్లిపాయ');
      expect(getProduceTeluguName('Brinjal')).toBe('వంకాయ');
      expect(getProduceTeluguName('Potato')).toBe('బంగాళాదుంప');
      expect(getProduceTeluguName('Chilli')).toBe('మిర్చి');
    });

    it('resolves transliterated names gracefully', () => {
      expect(getProduceTeluguName('tamata')).toBe('టమాటా');
      expect(getProduceTeluguName('vankaya')).toBe('వంకాయ');
      expect(getProduceTeluguName('mirchi')).toBe('మిర్చి');
    });

    it('returns null for unmapped items', () => {
      expect(getProduceTeluguName('UnknownExoticItem123')).toBeNull();
      expect(getProduceTeluguName('')).toBeNull();
    });
  });

  describe('4. Bilingual Anchor Integrity (PRODUCE_LEXICON)', () => {
    it('verifies that PRODUCE_LEXICON entries have non-empty bilingual anchors', () => {
      const entries = Object.values(PRODUCE_LEXICON);
      expect(entries.length).toBeGreaterThanOrEqual(10);

      for (const entry of entries) {
        expect(entry.canonicalEnglish).toBeTruthy();
        expect(entry.canonicalTelugu).toBeTruthy();
        expect(entry.category).toBeTruthy();
        expect(Array.isArray(entry.teluguVariants)).toBe(true);
        expect(Array.isArray(entry.transliterations)).toBe(true);
      }
    });
  });
});
