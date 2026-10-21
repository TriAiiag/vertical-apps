/**
 * apps/shared-logic/src/produce-lexicon.ts
 *
 * Bidirectional Indic Produce Lexicon & Search Normalizer.
 * Supports standard Telugu, dialectal variants (Rayalaseema / Coastal),
 * phonetic Latin transliterations, and canonical English catalog terms.
 */

export interface ProduceLexiconEntry {
    canonicalEnglish: string;
    canonicalTelugu: string;
    teluguVariants: string[];
    transliterations: string[];
    category: string;
}

export const PRODUCE_LEXICON: Record<string, ProduceLexiconEntry> = {
    tomato: {
        canonicalEnglish: 'Tomato',
        canonicalTelugu: 'టమాటా',
        teluguVariants: ['టమాట', 'టమాటో', 'తక్కాళి'],
        transliterations: ['tamata', 'thakkali', 'tamato', 'tomato', 'tomatoes'],
        category: 'Vegetables'
    },
    onion: {
        canonicalEnglish: 'Onion',
        canonicalTelugu: 'ఉల్లిపాయ',
        teluguVariants: ['ఉల్లి', 'ఎర్రగడ్డలు', 'ఎర్రగడ్డ'],
        transliterations: ['ullipaya', 'ulli', 'erragadda', 'yerragadda', 'onion', 'onions'],
        category: 'Vegetables'
    },
    brinjal: {
        canonicalEnglish: 'Brinjal',
        canonicalTelugu: 'వంకాయ',
        teluguVariants: ['వంకాయలు', 'గుత్తి వంకాయ'],
        transliterations: ['vankaya', 'gutthi vankaya', 'brinjal', 'eggplant', 'baingan'],
        category: 'Vegetables'
    },
    potato: {
        canonicalEnglish: 'Potato',
        canonicalTelugu: 'బంగాళాదుంప',
        teluguVariants: ['బంగాళదుంప', 'బంగాళా దుంప', 'ఆలూ', 'ఆలు', 'ఆలుగడ్డ', 'ఉర్లగడ్డ'],
        transliterations: ['bangaladumpa', 'aloo', 'alugadda', 'urlagadda', 'potato', 'potatoes'],
        category: 'Vegetables'
    },
    chilli: {
        canonicalEnglish: 'Chilli',
        canonicalTelugu: 'మిర్చి',
        // W1 r180 (r179 Seat C SC-2): Telugu neuter plurals of -ి stems mutate
        // the stem vowel (మిర్చి → మిర్చులు), invisible to substring matching —
        // మిర్చు/మిర్చులు/mirchulu added so the flagship AP commodity is
        // reachable in every inflected form (executed sim: 12→13-term family,
        // canonical always survives the cap).
        teluguVariants: ['మిర్చు', 'మిర్చులు', 'పచ్చిమిర్చి', 'ఎండుమిర్చి', 'మిరపకాయ'],
        transliterations: ['mirchi', 'mirchulu', 'pachimirchi', 'mirapakaya', 'chilli', 'chili', 'chillies'],
        category: 'Masala & Spices'
    },
    coriander: {
        canonicalEnglish: 'Coriander',
        canonicalTelugu: 'కొత్తిమీర',
        teluguVariants: ['కొత్తిమిర', 'ధనియాలు'],
        transliterations: ['kothimeera', 'kotthimeera', 'coriander', 'dhania'],
        category: 'Vegetables'
    },
    spinach: {
        canonicalEnglish: 'Spinach',
        canonicalTelugu: 'పాలకూర',
        teluguVariants: ['పాల కూర', 'స్పినాచ్'],
        transliterations: ['palakoora', 'palakura', 'spinach', 'paalakura'],
        category: 'Vegetables'
    },
    okra: {
        canonicalEnglish: 'Okra',
        canonicalTelugu: 'బెండకాయ',
        teluguVariants: ['బెండ', 'బెండకాయలు'],
        transliterations: ['bendakaya', 'benda', 'okra', 'bhindi', 'ladies finger'],
        category: 'Vegetables'
    },
    carrot: {
        canonicalEnglish: 'Carrot',
        canonicalTelugu: 'క్యారెట్',
        teluguVariants: ['క్యారట్', 'గజ్జరగడ్డ'],
        transliterations: ['carrot', 'kyaret', 'kyarot', 'gajjaragadda'],
        category: 'Vegetables'
    },
    drumstick: {
        canonicalEnglish: 'Drumstick',
        canonicalTelugu: 'మునగకాయ',
        teluguVariants: ['మునక్కాయ', 'మునగ'],
        transliterations: ['munagakaya', 'munakkaya', 'drumstick', 'moringa pods'],
        category: 'Vegetables'
    },
    moringa: {
        canonicalEnglish: 'Moringa Leaves',
        canonicalTelugu: 'మునగాకు',
        teluguVariants: ['మునగ ఆకు'],
        transliterations: ['munagaku', 'moringa', 'moringa leaves'],
        category: 'Vegetables'
    },
    banana: {
        canonicalEnglish: 'Banana',
        canonicalTelugu: 'అరటిపండు',
        teluguVariants: ['అరటి', 'అరటికాయ'],
        transliterations: ['arati', 'aratipandu', 'aratikaya', 'banana', 'bananas'],
        category: 'Fruits'
    },
    guava: {
        canonicalEnglish: 'Guava',
        canonicalTelugu: 'జామకాయ',
        teluguVariants: ['జామ', 'జామపండు'],
        transliterations: ['jama', 'jamakaya', 'jamapandu', 'guava'],
        category: 'Fruits'
    },
    turmeric: {
        canonicalEnglish: 'Turmeric',
        canonicalTelugu: 'పసుపు',
        teluguVariants: ['పసుపు కొమ్ములు'],
        transliterations: ['pasupu', 'turmeric', 'haldi'],
        category: 'Masala & Spices'
    },
    groundnut: {
        canonicalEnglish: 'Groundnut',
        canonicalTelugu: 'వేరుశెనగ',
        teluguVariants: ['పల్లీలు', 'శెనగకాయలు'],
        transliterations: ['verusenaga', 'palleelu', 'groundnut', 'peanut', 'peanuts'],
        category: 'Groceries'
    },
    jaggery: {
        canonicalEnglish: 'Jaggery',
        canonicalTelugu: 'బెల్లం',
        teluguVariants: ['తాటి బెల్లం', 'సేంద్రీయ బెల్లం'],
        transliterations: ['bellam', 'jaggery', 'organic jaggery'],
        category: 'Jaggery & Sweets'
    },
    rice: {
        canonicalEnglish: 'Rice',
        canonicalTelugu: 'వరి',
        teluguVariants: ['బియ్యం', 'వడ్లు'],
        transliterations: ['vari', 'biyyam', 'vadlu', 'rice', 'paddy'],
        category: 'Groceries'
    },
    mango: {
        canonicalEnglish: 'Mango',
        canonicalTelugu: 'మామిడి',
        teluguVariants: ['మామిడికాయ', 'మామిడిపండు'],
        transliterations: ['mamidi', 'mamidikaya', 'mamidipandu', 'mango', 'mangoes'],
        category: 'Fruits'
    },
    gongura: {
        canonicalEnglish: 'Gongura',
        canonicalTelugu: 'గోంగూర',
        teluguVariants: ['పుంటికూర'],
        transliterations: ['gongura', 'puntikura', 'sorrel leaves'],
        category: 'Vegetables'
    },
    millets: {
        canonicalEnglish: 'Millets',
        canonicalTelugu: 'చిరుధాన్యాలు',
        teluguVariants: ['సిరిధాన్యాలు', 'కొర్రలు', 'రాగులు', 'జొన్నలు'],
        transliterations: ['siridhanyalu', 'chirudhanyalu', 'korralu', 'ragulu', 'jonnalu', 'millets', 'ragi', 'jowar'],
        category: 'Groceries'
    },
    pulses: {
        canonicalEnglish: 'Pulses',
        canonicalTelugu: 'పప్పులు',
        teluguVariants: ['కందిపప్పు', 'పెసరపప్పు', 'మినపప్పు'],
        transliterations: ['pappu', 'pappulu', 'kandipappu', 'pesarapappu', 'minapappu', 'pulses', 'dal'],
        category: 'Groceries'
    },
    // W1 r180 (r179 Seat C C6): category-level Telugu words. The store
    // placeholder literally suggests కూరగాయలు / పండ్లు / మసాలాలు — all executed
    // server misses before these entries, because categories are indexed in
    // ENGLISH only. These entries fan the English category token into p_terms
    // so the FTS vector's category lexeme matches (same mechanics as the
    // working English q=vegetables → 16). Variants kept minimal + substring-
    // audited: no other lexicon string contains them and they contain no
    // other entry's Telugu (e.g. bare కూర would falsely match పాలకూర).
    vegetables: {
        canonicalEnglish: 'Vegetables',
        canonicalTelugu: 'కూరగాయలు',
        teluguVariants: ['కూరగాయ'],
        transliterations: ['kooragaya', 'kooragayalu', 'vegetables', 'vegetable'],
        category: 'Vegetables'
    },
    fruits: {
        canonicalEnglish: 'Fruits',
        canonicalTelugu: 'పండ్లు',
        teluguVariants: ['పండ్ల'],
        transliterations: ['pandlu', 'phalalu', 'fruits', 'fruit'],
        category: 'Fruits'
    },
    spices: {
        canonicalEnglish: 'Masala & Spices',
        canonicalTelugu: 'మసాలాలు',
        teluguVariants: ['మసాలా', 'మసాల'],
        transliterations: ['masala', 'masalu', 'masalalu', 'spices', 'spice'],
        category: 'Masala & Spices'
    },
    pickles: {
        canonicalEnglish: 'Pickles & Preserves',
        canonicalTelugu: 'ఊరగాయలు',
        teluguVariants: ['ఊరగాయ', 'ఆవకాయ', 'అవకాయ', 'ఆవకాయలు'],
        transliterations: ['oorgaya', 'uragaya', 'avakaya', 'pickles', 'pickle'],
        category: 'Pickles & Preserves'
    },
    ash_gourd: {
        canonicalEnglish: 'Ash Gourd',
        canonicalTelugu: 'బూడిదగుమ్మడి',
        teluguVariants: ['బూడిద గుమ్మడి', 'బూదిదగుమ్మడి', 'బూదిద గుమ్మడి', 'గుమ్మడికాయ'],
        transliterations: ['boodidagummadi', 'budidagummadi', 'ash gourd', 'winter melon', 'gummadikaya'],
        category: 'Vegetables'
    },
    bitter_gourd: {
        canonicalEnglish: 'Bitter Gourd',
        canonicalTelugu: 'కాకరకాయ',
        teluguVariants: ['కాకర', 'కాకర కాయ', 'కాకరకాయలు'],
        transliterations: ['kakara', 'kakarakaya', 'karela', 'bitter gourd'],
        category: 'Vegetables'
    },
    ginger: {
        canonicalEnglish: 'Ginger',
        canonicalTelugu: 'అల్లం',
        teluguVariants: ['అల్లము'],
        transliterations: ['allam', 'allamu', 'ginger', 'adrak'],
        category: 'Masala & Spices'
    }
};

/**
 * Level 3 NLP Tokenizer & Positive Allowlist for Indic/English Search:
 * Uses Intl.Segmenter (if supported) for grapheme-cluster and word boundary awareness.
 * Enforces a positive allowlist: Telugu Unicode range (\u0C00-\u0C7F), English alphanumeric (a-zA-Z0-9),
 * spaces, and hyphens. Mathematically eliminates PostgREST injection characters (,), colons, periods,
 * and quotes without corrupting multi-byte Telugu conjuncts.
 */
export function tokenizeSearchQuery(rawQuery: string): string[] {
    if (!rawQuery) return [];

    // Positive allowlist: Keep ONLY Telugu script (\u0C00-\u0C7F), English alphanumeric, spaces, hyphens
    const sanitized = rawQuery
        .replace(/[\x00-\x1F\x7F]/g, ' ')
        .replace(/[^\u0C00-\u0C7Fa-zA-Z0-9\s-]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 200);

    if (!sanitized) return [];

    const tokens: string[] = [];

    // Use Intl.Segmenter if available in the runtime environment (Node 16+ / modern browsers)
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
        try {
            const segmenter = new Intl.Segmenter(['te', 'en'], { granularity: 'word' });
            for (const segment of segmenter.segment(sanitized)) {
                if (segment.isWordLike) {
                    const word = segment.segment.trim().toLowerCase();
                    if (word.length >= 2 && word.length <= 64) {
                        tokens.push(word);
                    }
                }
            }
        } catch {
            // Fallback if locale initialization fails
            for (const part of sanitized.split(' ')) {
                const word = part.trim().toLowerCase();
                if (word.length >= 2 && word.length <= 64) {
                    tokens.push(word);
                }
            }
        }
    } else {
        // Fallback standard word tokenizer
        for (const part of sanitized.split(' ')) {
            const word = part.trim().toLowerCase();
            if (word.length >= 2 && word.length <= 64) {
                tokens.push(word);
            }
        }
    }

    return Array.from(new Set(tokens)).slice(0, 8);
}

/**
 * Normalizes input by trimming, converting to lowercase,
 * and stripping superfluous whitespace or punctuation.
 */
export function normalizeQuery(q: string): string {
    return q.trim().toLowerCase();
}

/**
 * W1 r180 (r179 Seat C C5): pure-English function words are dropped BEFORE
 * lexicon expansion. 'or' substring-matches coriander/moringa
 * (c-OR-iander, m-OR-inga) and each hit dumps a full commodity family into
 * the term budget — "tomato or brinjal" deterministically evicted ALL of
 * brinjal's terms while injecting an irrelevant commodity. Telugu queries
 * are unaffected (script-segmented tokens never match this list).
 */
const ENGLISH_STOPWORDS = new Set([
    'a', 'an', 'the', 'or', 'and', 'of', 'in', 'on', 'at', 'to', 'for',
    'with', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'by', 'from',
    'as', 'it', 'its', 'this', 'that', 'these', 'those', 'but', 'not', 'no',
    'nor', 'so', 'if', 'then', 'than', 'when', 'where', 'who', 'whom', 'what',
    'which', 'how', 'all', 'any', 'both', 'each', 'few', 'more', 'most',
    'other', 'some', 'such', 'only', 'own', 'same', 'too', 'very', 'can',
    'will', 'just', 'should', 'now'
]);

/**
 * Given a raw search query (e.g. "టమాటా", "tamata", "Tomato", "పాలకూర"),
 * uses the Level 3 Tokenizer and produces an expanded set of matching search terms
 * across canonical English, Telugu script variants, and phonetic transliterations.
 */
export function expandSearchTerms(rawQuery: string): string[] {
    const tokens = tokenizeSearchQuery(rawQuery).filter(t => !ENGLISH_STOPWORDS.has(t));
    if (tokens.length === 0) return [];

    const matches = new Set<string>();

    for (const t of tokens) {
        matches.add(t);
        const lowerToken = t.toLowerCase();

        for (const entry of Object.values(PRODUCE_LEXICON)) {
            const isEnglishMatch = entry.canonicalEnglish.toLowerCase().includes(lowerToken) || lowerToken.includes(entry.canonicalEnglish.toLowerCase());
            const isTeluguCanonicalMatch = entry.canonicalTelugu.includes(t) || t.includes(entry.canonicalTelugu);
            const isTeluguVariantMatch = entry.teluguVariants.some(v => v.includes(t) || t.includes(v));
            const isTranslitMatch = entry.transliterations.some(tr => {
                const trLower = tr.toLowerCase();
                // W1 r180 (r179 Seat C C7): symmetric containment — 'mirch'
                // now matches 'mirchi' the same way 'cor' matches 'Coriander'
                // via the English arm. Recall-favoring, bounded by the cap
                // and OR-semantics.
                return trLower === lowerToken || lowerToken.includes(trLower) || trLower.includes(lowerToken);
            });

            if (isEnglishMatch || isTeluguCanonicalMatch || isTeluguVariantMatch || isTranslitMatch) {
                matches.add(entry.canonicalEnglish);
                matches.add(entry.canonicalTelugu);
                entry.teluguVariants.forEach(v => matches.add(v));
                entry.transliterations.forEach(tr => matches.add(tr));
            }
        }
    }

    // W1 r180 (r179 C5/C8): cap raised 12 → 24. The eviction is
    // insertion-ordered, so a saturated entry (chilli post-patch = 13 terms)
    // starved co-queried commodities under 12. RPC OR-clause cost is
    // negligible at this catalog size (websearch_to_tsquery handles dozens
    // of ORs); the route re-slices to the same bound.
    return Array.from(matches).slice(0, 24);
}

/**
 * Returns canonical Telugu name for a given English produce name or transliteration.
 */
export function getProduceTeluguName(nameOrTranslit: string): string | null {
    if (!nameOrTranslit) return null;
    const lower = nameOrTranslit.toLowerCase().trim();
    for (const [key, entry] of Object.entries(PRODUCE_LEXICON)) {
        if (
            lower.includes(key) ||
            lower.includes(entry.canonicalEnglish.toLowerCase()) ||
            entry.transliterations.some(t => t.toLowerCase() === lower || lower.includes(t.toLowerCase()))
        ) {
            return entry.canonicalTelugu;
        }
    }
    return null;
}

/**
 * Resolves crop category supporting both English and Telugu inputs.
 */
export function getProduceCategory(cropName: string): string {
    if (!cropName) return 'Vegetables';
    const lower = cropName.trim().toLowerCase();

    for (const entry of Object.values(PRODUCE_LEXICON)) {
        if (
            entry.canonicalEnglish.toLowerCase().includes(lower) ||
            entry.canonicalTelugu === cropName.trim() ||
            entry.teluguVariants.includes(cropName.trim()) ||
            entry.transliterations.includes(lower)
        ) {
            return entry.category;
        }
    }
    return 'Vegetables';
}
