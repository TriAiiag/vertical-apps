/**
 * Locale-aware measure-word formatter for agricultural produce & FMCG goods.
 * (Batch 2 P0-1, Issue #103; r195 NN-24 + owner i18n directive).
 *
 * WHY LOCALE TABLES AND NOT TRANSLATION:
 * Indian market fraction vocabulary is per-language knowledge, not string
 * translation. The same 0.25 kg is:
 *   te-IN: "పావు కిలో"          (traditional Telugu quarter-word)
 *   hi-IN: "पाव किलो"            (paav — cognate, but the SYSTEM differs:
 *                               1.75 = "पौने दो" = "two-less-quarter")
 *   en-IN: "250 g"               (decimal — no traditional fraction words)
 * Telugu builds compound fractions after the unit (కిలో పావు = kilo+quarter);
 * Hindi builds them from the NEXT integer downward (पौने दो = 2−¼). A
 * translation layer cannot derive these — only per-locale tables can.
 *
 * Telugu (Santha / Rythu Bazar register, natural forms — NN-24):
 *   0.25 -> "పావు కిలో"        1     -> "1 కిలో"
 *   0.5  -> "అర కిలో"          1.25  -> "కిలో పావు"
 *   0.75 -> "750 గ్రాములు"      1.5   -> "ఒకటిన్నర కిలో"  (natural; was కిలో సగం calque)
 *   1.75 -> "కిలో ముప్పావు"     2.5   -> "రెండున్నర కిలోలు"
 *   n>=2 fractions -> "nన్నర కిలోలు" (రెండున్నర/మూడున్నర/... up to తొమ్మిదిన్నర)
 *
 * For non-kg items (bunch/bundle -> కట్ట/కట్టలు, piece -> కాయ/కాయలు, etc.):
 *   1 -> "1 కట్ట" / "1 పూస" / "1 కాయ";  n -> "n కట్టలు" / "n పూసలు" / "n కాయలు"
 */

export type MeasureLocale = 'te' | 'hi' | 'en';

/** Telugu number words 1..9 for the n-and-a-half compounds (రెండున్నర = 2½). */
const TE_NUM = ['', 'ఒకటి', 'రెండు', 'మూడు', 'నాలుగు', 'ఐదు', 'ఆరు', 'ఏడు', 'ఎనిమిది', 'తొమ్మిది'];
/** Telugu n-and-a-half compounds: 1½ ఒకటిన్నర, 2½ రెండున్నర, ... 9½ తొమ్మిదిన్నర. */
const TE_HALF = ['', 'ఒకటిన్నర', 'రెండున్నర', 'మూడున్నర', 'నాలుగున్నర', 'ఐదిన్నర', 'ఆరిన్నర', 'ఏడిన్నర', 'ఎనిమిదిన్నర', 'తొమ్మిదిన్నర'];

/** Hindi number words 1..10 for the traditional fraction system. */
const HI_NUM = ['', 'एक', 'दो', 'तीन', 'चार', 'पांच', 'छह', 'सात', 'आठ', 'नौ', 'दस'];

/**
 * Hindi traditional fraction words:
 *   ¼ = पाव (paav), ½ = आधा/डेढ़/ढाई, x−¼ = पौने x, x+¼ = सवा x, x+½ = साढ़े x.
 * Reference: bazaar convention across the Hindi belt.
 */
function hindiKgWords(qty: number): string | null {
    const whole = Math.floor(qty);
    const frac = qty - whole;
    if (whole === 0) {
        if (frac === 0.25) return 'पाव किलो';
        if (frac === 0.5) return 'आधा किलो';
        if (frac === 0.75) return 'पौने एक किलो';
        return null;
    }
    if (frac === 0.25) return whole === 1 ? 'सवा किलो' : `सवा ${HI_NUM[whole]} किलो`;
    if (frac === 0.5) {
        if (whole === 1) return 'डेढ़ किलो';
        if (whole === 2) return 'ढाई किलो';
        if (whole <= 10) return `साढ़े ${HI_NUM[whole]} किलो`;
        return null;
    }
    if (frac === 0.75) return `पौने ${HI_NUM[whole + 1]} किलो`;
    return null;
}

function teluguKgWords(qty: number): string | null {
    const whole = Math.floor(qty);
    const frac = qty - whole;
    if (frac === 0.5) {
        if (whole === 0) return 'అర కిలో';
        if (whole >= 1 && whole <= 9) return `${TE_HALF[whole]} కిలో${whole === 1 ? '' : 'లు'}`;
        return null;
    }
    if (whole === 0) {
        if (frac === 0.25) return 'పావు కిలో';
        if (frac === 0.75) return '750 గ్రాములు';
        return null;
    }
    if (whole === 1) {
        if (frac === 0.25) return 'కిలో పావు';
        if (frac === 0.75) return 'కిలో ముప్పావు';
        return null;
    }
    return null; // whole numbers and non-dyadic fractions fall through to decimal
}

/** Non-kg unit vocabulary per locale. */
const UNIT_WORDS: Record<MeasureLocale, Record<string, { one: string; many: string }>> = {
    te: {
        bunch: { one: 'కట్ట', many: 'కట్టలు' },
        bead: { one: 'పూస', many: 'పూసలు' },
        piece: { one: 'కాయ', many: 'కాయలు' },
        box: { one: 'డబ్బా', many: 'డబ్బాలు' },
    },
    hi: {
        bunch: { one: 'गठ्ठर', many: 'गठ्ठर' },
        bead: { one: 'पीस', many: 'पीस' },
        piece: { one: 'पीस', many: 'पीस' },
        box: { one: 'डिब्बा', many: 'डिब्बे' },
    },
    en: {
        bunch: { one: 'bunch', many: 'bunches' },
        bead: { one: 'bead', many: 'beads' },
        piece: { one: 'piece', many: 'pieces' },
        box: { one: 'box', many: 'boxes' },
    },
};

function normalizeUnit(unit: string | undefined): string {
    const u = (unit ?? 'kg').toLowerCase().trim();
    if (u === 'kilogram' || u === 'kgs') return 'kg';
    if (u === 'bundle' || u === 'కట్ట') return 'bunch';
    if (u === 'poosa' || u === 'పూస') return 'bead';
    // NN-24: 'ఒకటి' ("one") removed as a piece alias — semantically wrong.
    if (u === 'item' || u === 'కాయ') return 'piece';
    if (u === 'డబ్బా') return 'box';
    if (u === 'l') return 'liter';
    if (u === 'లీటరు') return 'liter';
    return u;
}

export function formatMeasureQuantity(quantity: number, unit = 'kg', locale: MeasureLocale = 'te'): string {
    const u = normalizeUnit(unit);
    const qty = Number(quantity);
    const loc = (locale ?? 'te') as MeasureLocale;

    if (u === 'kg') {
        if (loc === 'te') {
            const w = teluguKgWords(qty);
            if (w) return w;
            if (qty === 1) return '1 కిలో';
            return `${qty} కిలోలు`;
        }
        if (loc === 'hi') {
            const w = hindiKgWords(qty);
            if (w) return w;
            if (Number.isInteger(qty) && qty >= 2) return `${qty} किलो`;
            return `${qty} किलो`;
        }
        // en-IN: decimal register (no traditional fraction words)
        if (qty < 1) return `${Math.round(qty * 1000)} g`;
        return `${qty} kg`;
    }

    if (u === 'liter') {
        if (loc === 'te') {
            if (qty === 0.25) return 'పావు లీటరు';
            if (qty === 0.5) return 'అర లీటరు';
            if (qty === 0.75) return '750 ml'; // NN-24: 'మి.లీ.' wrong register
            if (qty === 1) return '1 లీటరు';
            if (qty === 1.5) return 'ఒకటిన్నర లీటరు';
            if (qty >= 2 && qty <= 9.5 && (qty * 2) % 1 === 0 && !Number.isInteger(qty)) {
                return `${TE_HALF[Math.floor(qty)]} లీటర్లు`;
            }
            return `${qty} లీటర్లు`;
        }
        if (loc === 'hi') {
            if (qty === 0.5) return 'आधा लीटर';
            if (qty === 1) return '1 लीटर';
            if (qty === 1.5) return 'डेढ़ लीटर';
            if (qty === 2.5) return 'ढाई लीटर';
            if (qty < 1) return `${Math.round(qty * 1000)} ml`;
            return `${qty} लीटर`;
        }
        if (qty < 1) return `${Math.round(qty * 1000)} ml`;
        return `${qty} L`;
    }

    const vocab = UNIT_WORDS[loc]?.[u];
    if (vocab) {
        return qty === 1 ? `1 ${vocab.one}` : `${qty} ${vocab.many}`;
    }

    return `${qty} ${unit ?? ''}`.trim();
}

/**
 * Returns a bilingual format for receipts or notifications:
 * e.g. "పావు కిలో (0.25 kg)" or "1 కట్ట (1 bunch)"
 */
export function formatMeasureQuantityBilingual(quantity: number, unit = 'kg', locale: MeasureLocale = 'te'): string {
    const telugu = formatMeasureQuantity(quantity, unit, locale);
    return `${telugu} (${quantity} ${unit})`;
}
