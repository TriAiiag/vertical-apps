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
      expect(expanded.length).toBeLessThanOrEqual(24);
    });

    it('expands English query "Tomato" to include Telugu canonical and variants', () => {
      const expanded = expandSearchTerms('Tomato');
      expect(expanded).toContain('Tomato');
      expect(expanded).toContain('టమాటా');
      expect(expanded.length).toBeLessThanOrEqual(24);
    });

    it('expands phonetic Latin transliteration "tamata" to canonical English and Telugu', () => {
      const expanded = expandSearchTerms('tamata');
      expect(expanded).toContain('Tomato');
      expect(expanded).toContain('టమాటా');
      expect(expanded.length).toBeLessThanOrEqual(24);
    });

    it('expands phonetic Latin transliteration "ullipaya" to Onion and Telugu', () => {
      const expanded = expandSearchTerms('ullipaya');
      expect(expanded).toContain('Onion');
      expect(expanded).toContain('ఉల్లిపాయ');
      expect(expanded.length).toBeLessThanOrEqual(24);
    });

    it('caps expanded terms (W1 r180: 24, raised from 12 — see below)', () => {
      const expanded = expandSearchTerms('tomato onion brinjal chilli potato coriander');
      expect(expanded.length).toBeLessThanOrEqual(24);
    });
  });

  describe('2b. W1 r180 regressions: chilli plurals, category words, stopwords, cap budget (r179 Seat C)', () => {
    it('expands the Telugu plural మిర్చులు to the chilli family (stem-vowel mutation మిర్చి→మిర్చులు)', () => {
      const expanded = expandSearchTerms('మిర్చులు');
      expect(expanded).toContain('Chilli');
      expect(expanded).toContain('మిర్చి');
      expect(expanded).toContain('మిర్చు');
      expect(expanded).toContain('mirchulu');
    });

    it('expands the singular oblique stem మిర్చు (e.g. "మిర్చు కిలో") to the chilli family', () => {
      const expanded = expandSearchTerms('మిర్చు');
      expect(expanded).toContain('Chilli');
      expect(expanded).toContain('మిర్చి');
    });

    it('expands the placeholder-suggested Telugu category words to their English category tokens', () => {
      // The store placeholder literally suggests కూరగాయలు / పండ్లు / మసాలాలు —
      // all server misses pre-r180 (categories are indexed in English only).
      const vegetables = expandSearchTerms('కూరగాయలు');
      expect(vegetables).toContain('Vegetables');
      const fruits = expandSearchTerms('పండ్లు');
      expect(fruits).toContain('Fruits');
      const spices = expandSearchTerms('మసాలాలు');
      expect(spices).toContain('spices');
      const pickles = expandSearchTerms('ఊరగాయలు');
      expect(pickles).toContain('pickles');
      const avakaya = expandSearchTerms('ఆవకాయ');
      expect(avakaya).toContain('Pickles & Preserves');
      const avakayaShort = expandSearchTerms('అవకాయ');
      expect(avakayaShort).toContain('Pickles & Preserves');
      const aloo = expandSearchTerms('ఆలు');
      expect(aloo).toContain('Potato');
      const alugadda = expandSearchTerms('ఆలుగడ్డ');
      expect(alugadda).toContain('Potato');
      const alugaddaEn = expandSearchTerms('alugadda');
      expect(alugaddaEn).toContain('Potato');
      const ashGourdStd = expandSearchTerms('బూడిదగుమ్మడి');
      expect(ashGourdStd).toContain('Ash Gourd');
      const ashGourdDialect = expandSearchTerms('బూదిదగుమ్మడి');
      expect(ashGourdDialect).toContain('Ash Gourd');
      const bitterGourd = expandSearchTerms('కాకర');
      expect(bitterGourd).toContain('Bitter Gourd');
      const ginger = expandSearchTerms('అల్లం');
      expect(ginger).toContain('Ginger');
    });

    it('drops pure-English stopwords BEFORE expansion ("or" no longer injects coriander)', () => {
      const expanded = expandSearchTerms('or');
      expect(expanded).toEqual([]);
      expect(expanded).not.toContain('Coriander');
    });

    it('keeps co-queried commodities inside the term budget (the "tomato or brinjal" eviction regression)', () => {
      const expanded = expandSearchTerms('tomato or brinjal');
      expect(expanded).toContain('Tomato');
      expect(expanded).toContain('Brinjal');   // r179 C5: brinjal was 100% evicted under the 12-cap
      expect(expanded).toContain('వంకాయ');
      expect(expanded).not.toContain('Coriander'); // 'or' must not inject an irrelevant commodity
      expect(expanded.length).toBeLessThanOrEqual(24);
    });

    it('matches transliteration prefixes symmetrically ("mirch" now behaves like "cor")', () => {
      const expanded = expandSearchTerms('mirch');
      expect(expanded).toContain('Chilli');   // r179 C7: prefix-blind arm fixed
    });

    it('does NOT pollute exact commodity queries with category fan-out (substring audit)', () => {
      // అరటిపండు contains పండు but NOT పండ్ల — the fruits entry must not hijack a banana query
      const banana = expandSearchTerms('అరటిపండు');
      expect(banana).toContain('Banana');
      expect(banana).not.toContain('Fruits');
      // పాలకూర contains కూర — the vegetables entry (no bare కూర variant) must not hijack spinach
      const spinach = expandSearchTerms('పాలకూర');
      expect(spinach).toContain('Spinach');
      expect(spinach).not.toContain('Vegetables');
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
