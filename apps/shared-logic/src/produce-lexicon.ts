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
        teluguVariants: ['బంగాళదుంప', 'ఆలూ', 'ఉర్లగడ్డ'],
        transliterations: ['bangaladumpa', 'aloo', 'urlagadda', 'potato', 'potatoes'],
        category: 'Vegetables'
    },
    chilli: {
        canonicalEnglish: 'Chilli',
        canonicalTelugu: 'మిర్చి',
        teluguVariants: ['పచ్చిమిర్చి', 'ఎండుమిర్చి', 'మిరపకాయ'],
        transliterations: ['mirchi', 'pachimirchi', 'mirapakaya', 'chilli', 'chili', 'chillies'],
        category: 'Spices'
    },
    coriander: {
        canonicalEnglish: 'Coriander',
        canonicalTelugu: 'కొత్తిమీర',
        teluguVariants: ['కొత్తిమిర', 'ధనియాలు'],
        transliterations: ['kothimeera', 'kotthimeera', 'coriander', 'dhania'],
        category: 'Leafy Greens'
    },
    spinach: {
        canonicalEnglish: 'Spinach',
        canonicalTelugu: 'పాలకూర',
        teluguVariants: ['పాల కూర', 'స్పినాచ్'],
        transliterations: ['palakoora', 'palakura', 'spinach', 'paalakura'],
        category: 'Leafy Greens'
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
        category: 'Leafy Greens'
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
        category: 'Spices'
    },
    groundnut: {
        canonicalEnglish: 'Groundnut',
        canonicalTelugu: 'వేరుశెనగ',
        teluguVariants: ['పల్లీలు', 'శెనగకాయలు'],
        transliterations: ['verusenaga', 'palleelu', 'groundnut', 'peanut', 'peanuts'],
        category: 'Legumes'
    },
    jaggery: {
        canonicalEnglish: 'Jaggery',
        canonicalTelugu: 'బెల్లం',
        teluguVariants: ['తాటి బెల్లం', 'సేంద్రీయ బెల్లం'],
        transliterations: ['bellam', 'jaggery', 'organic jaggery'],
        category: 'Jaggery & Sweets'
    }
};

/**
 * Normalizes input by trimming, converting to lowercase,
 * and stripping superfluous whitespace or punctuation.
 */
export function normalizeQuery(q: string): string {
    return q.trim().toLowerCase();
}

/**
 * Given a raw search query (e.g. "టమాటా", "tamata", "Tomato", "పాలకూర"),
 * returns an array of expanded search terms across English, Telugu script,
 * and transliterations to match against DB columns.
 */
export function expandSearchTerms(rawQuery: string): string[] {
    const q = normalizeQuery(rawQuery);
    if (!q) return [];

    const matches = new Set<string>();
    matches.add(rawQuery.trim());

    for (const entry of Object.values(PRODUCE_LEXICON)) {
        const isEnglishMatch = entry.canonicalEnglish.toLowerCase().includes(q) || q.includes(entry.canonicalEnglish.toLowerCase());
        const isTeluguCanonicalMatch = entry.canonicalTelugu.includes(rawQuery.trim()) || rawQuery.trim().includes(entry.canonicalTelugu);
        const isTeluguVariantMatch = entry.teluguVariants.some(v => v.includes(rawQuery.trim()) || rawQuery.trim().includes(v));
        const isTranslitMatch = entry.transliterations.some(t => t.toLowerCase() === q || q.includes(t.toLowerCase()));

        if (isEnglishMatch || isTeluguCanonicalMatch || isTeluguVariantMatch || isTranslitMatch) {
            matches.add(entry.canonicalEnglish);
            matches.add(entry.canonicalTelugu);
            entry.teluguVariants.forEach(v => matches.add(v));
            entry.transliterations.forEach(t => matches.add(t));
        }
    }

    return Array.from(matches);
}

/**
 * Returns canonical Telugu name for a given English produce name.
 */
export function getProduceTeluguName(englishName: string): string | null {
    if (!englishName) return null;
    const lower = englishName.toLowerCase();
    for (const [key, entry] of Object.entries(PRODUCE_LEXICON)) {
        if (lower.includes(key) || lower.includes(entry.canonicalEnglish.toLowerCase())) {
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
