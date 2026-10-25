/**
 * Step 2 Phase 2 — Localized product-variant title synthesizer.
 * (Issue #103; r207 PC-4/PC-5/PC-6, r208 §1.4–§1.6, r209 Part E binding
 * conditions 1/5 + erratum E-4.)
 *
 * CONTRACT (PC-9, grounded in the live money-path idiom at
 * apps/os-gateway/src/features/checkout/order-persister.ts:165
 * `${name} (${measure})`):
 *
 *   formatVariantTitle(product, variant, locale?) -> "<base name> (<qualifier>)"
 *
 *   1. Locale narrowing (PC-4): BCP-47 primary subtag, case-normalized,
 *      intersected with {'te','hi','en'}. Absent/null/undefined/empty -> 'te'
 *      (store default). Present-but-unmappable (ta, kn, fr, non-Indic) -> 'en'
 *      (neutral Indian-English decimal register; never coerce Tamil or
 *      Kannada speakers onto Telugu script). Never forwarded un-narrowed.
 *   2. Base name: 'te' uses name_telugu when non-empty, else falls back to
 *      name. 'hi'/'en' use name. (The en -> name_telugu fallback is dead code
 *      by design: `name` is the base column — r207 zero-fabrication advisory.)
 *   3. Qualifier: a non-sentinel, non-empty variant.title is a qualitative
 *      variant name and is used as-is. An empty or unit-sentinel title (the
 *      Phase-1 backfill echo class, e.g. 'kg', '1 unit', '(dozen)', '100g')
 *      is replaced by the measure phrase synthesized from (quantity, unit).
 *   4. Hygiene guarantees: the output contains ZERO phantom "()" (empty
 *      qualifier collapses to the bare base name) and ZERO double/nested
 *      parentheses (a qualitative title's own parens are folded to spaces
 *      before the single re-wrap).
 *
 * SENTINEL SINGLE-SOURCING (PC-5/PC-7): SENTINEL_UNIT_TOKENS is the one
 * runtime whitelist; the PC-7 migration
 * 20261024000001_retitle_variant_sentinels.sql carries the identical 42-token
 * IN-list. The O-4 jest battery asserts case-normalized set-equality between
 * the two (plus the twin-SHA byte identity of the dual migration trees) so
 * they can never drift silently.
 *
 * RENDER-SIDE UNIT NORMALIZATION (PC-5c, in-scope per r209 Part E-5):
 * the live unit spellings emitted by JayeonOS-Native ListingPortal.tsx:5-11
 * (kg / litre / bunch / dozen / piece / 100g) and the 34.0_simulation_seed.sql
 * rows ('dozen' on Nendran Banana) are normalized HERE, before delegating to
 * formatMeasureQuantity. measure-words.ts and normalizeUnit are append-only
 * in Phase-2 (PC-4) and are not modified by this module.
 *
 * REGISTER DECISIONS ON RECORD:
 *   - Grams (PC-6): multiples of 250 g (>= 250) fold to kilograms and render
 *     through teluguKgWords (250g -> పావు కిలో, 500g -> అర కిలో,
 *     750g -> "750 గ్రాములు" retail-stamp register, 1000g -> 1 కిలో).
 *     All NON-250-multiple grams render "N గ్రాములు" with Western digits
 *     (100g/150g/200g/300g/400g/450g) — NOT వంద గ్రాములు speech forms.
 *   - Milliliters (E-4 corrected rule): only 250 ml and 500 ml fold to
 *     liters (పావు లీటరు / అర లీటరు); every other ml quantity renders with
 *     a Latin unit in Telugu ("750 ml"), matching the NN-24 retail-packaging
 *     standard pinned at measure-words.ts:145.
 *   - Dozen: Latin-stable count unit ("2 dozen") in every locale. No Telugu
 *     dozen-word is adjudicated on record; fabricating డజన్లు would be a
 *     C-L class defect. Registered for Phase-2b data-or-adjudicate.
 *   - Sub-1 non-dyadic kg folding (e.g. 0.3 kg -> "300 గ్రాములు") is deferred
 *     to Phase-2b per r208 §1.6 (requires catalog-wide weight-convention
 *     auditing to avoid precision loss on bulk grain weighments).
 */

import { formatMeasureQuantity, type MeasureLocale } from './measure-words';

// ─── Public contract types (PC-9) ─────────────────────────────────────────

export interface ProductTitleInput {
    /** Base product name (products.name — TEXT NOT NULL, init_schema.sql:82). */
    name: string;
    /** Canonical Telugu produce name (products.name_telugu — TEXT, :83). */
    name_telugu?: string | null;
}

export interface VariantTitleInput {
    /** Qualitative variant title or empty string (product_variants.title, :27). */
    title?: string | null;
    /** Measurement unit spelling (product_variants.unit, :28). */
    unit?: string | null;
    /** Structured pack weight / count (product_variants.quantity, :29). */
    quantity?: number | string | null;
}

// ─── Sentinel whitelist (single-sourced with the PC-7 migration) ──────────

/**
 * The 42-token unit-sentinel whitelist (r208 §1.5 / r209 PC-5). Any
 * product_variants.title that reduces to one of these tokens after the
 * pre-treatment pipeline below is a unit echo, not a qualitative variant
 * name, and must be retitled/synthesized. The PC-7 migration's IN-list is
 * byte-parity-checked against this set by the O-4 jest battery.
 */
export const SENTINEL_UNIT_TOKENS: ReadonlySet<string> = new Set([
    // Latin mass / volume spellings
    'kg', 'kgs', 'kilogram', 'kilograms', 'g', 'gm', 'gms', 'gram', 'grams',
    // Count / packaging spellings ('1 unit' is the Phase-1 backfill default)
    'unit', '1 unit', 'piece', 'item', 'bunch', 'bundle', 'box',
    // Liquid spellings (ListingPortal emits 'litre'; measure-words 'liter')
    'l', 'liter', 'litre', 'litres', 'liters', 'ltr', 'ml',
    'milliliter', 'milliliters',
    // Transliterated and Telugu measure words
    'bead', 'poosa', 'dozen',
    'పూస', 'కిలో', 'కిలోలు', 'గ్రాము', 'గ్రాములు',
    'లీటరు', 'లీటర్లు', 'కట్ట', 'కట్టలు', 'కాయ', 'కాయలు',
    'డబ్బా', 'డబ్బాలు', 'పూసలు',
]);

// ─── Locale narrowing (PC-4) ──────────────────────────────────────────────

const LOCALE_WHITELIST: ReadonlySet<string> = new Set(['te', 'hi', 'en']);

/**
 * Narrows an arbitrary locale input to a supported MeasureLocale.
 * BCP-47 primary subtag extraction ('te-IN' -> 'te'), case-normalized
 * ('TE' -> 'te'), whitelist intersection {'te','hi','en'}.
 * Absent/null/undefined/empty -> 'te' (store default).
 * Present-but-unmappable (ta/kn/fr/non-Indic) -> 'en'.
 */
export function narrowLocale(locale?: string | null): MeasureLocale {
    if (locale == null) return 'te';
    const parts = String(locale).trim().toLowerCase().split(/[-_]/);
    const primary = parts.length > 0 ? parts[0] : '';
    if (primary === '') return 'te';
    return LOCALE_WHITELIST.has(primary) ? (primary as MeasureLocale) : 'en';
}

// ─── Sentinel detection (PC-5 pre-treatment pipeline) ─────────────────────

/**
 * Pre-treatment pipeline (order-matched to the PC-7 SQL pipeline per the
 * r209 E-6 amendment): trim -> strip outer parentheses -> strip trailing
 * dots -> strip leading digits/spaces/dots (compound tokens) -> LOWER.
 * Catches '(kg)', 'kg.', 'kg\t', '100g', '2litre', '1 unit', 'KG', 'Dozen'.
 */
export function isUnitSentinel(raw: string | null | undefined): boolean {
    let t = (raw ?? '').trim();
    if (t === '') return false;
    t = t.replace(/^\(+|\)+$/g, '').trim();
    t = t.replace(/\.+$/, '').trim();
    t = t.replace(/^[\d\s.]+/, '').trim();
    if (t === '') return false;
    return SENTINEL_UNIT_TOKENS.has(t.toLowerCase());
}

// ─── Render-side unit normalization (PC-5c) ───────────────────────────────

/**
 * Alias map for live unit spellings that measure-words normalizeUnit does
 * not cover (append-only discipline: measure-words.ts is NOT modified).
 * Applied AFTER lowercasing and BEFORE compound parsing delegates to
 * formatMeasureQuantity (whose own normalizeUnit runs on the result —
 * idempotent by construction).
 */
const UNIT_ALIAS: Readonly<Record<string, string>> = {
    // ListingPortal 'litre' family -> canonical 'liter'
    litre: 'liter', litres: 'liter', liters: 'liter', ltr: 'liter',
    milliliter: 'ml', milliliters: 'ml',
    // Gram family -> canonical 'g' (grams branch lives in this module)
    gram: 'g', grams: 'g', gm: 'g', gms: 'g',
    // Kilogram family -> canonical 'kg'
    kilogram: 'kg', kilograms: 'kg',
    // Telugu unit spellings -> canonical English keys
    'కిలో': 'kg', 'కిలోలు': 'kg',
    'గ్రాము': 'g', 'గ్రాములు': 'g',
    'లీటరు': 'liter', 'లీటర్లు': 'liter',
    'కట్ట': 'bunch', 'కట్టలు': 'bunch',
    'పూస': 'bead', 'పూసలు': 'bead',
    'కాయ': 'piece', 'కాయలు': 'piece',
    'డబ్బా': 'box', 'డబ్బాలు': 'box',
};

/** Compound unit pattern: a leading quantity fused to the unit ('100g', '2litre'). */
const COMPOUND_UNIT_RE = /^(\d+(?:\.\d+)?)\s*(.+)$/;

/**
 * Synthesizes the localized measure phrase for a (quantity, unit) pair.
 * Returns '' when no honest phrase is producible (missing/NaN quantity),
 * which the caller collapses to a paren-free title.
 */
function resolveMeasurePhrase(
    quantity: number,
    unit: string | null | undefined,
    loc: MeasureLocale,
): string {
    if (!Number.isFinite(quantity)) return '';

    let u = (unit ?? '').trim().toLowerCase();
    if (u === '') u = 'kg'; // product_variants.unit is NOT NULL DEFAULT 'kg'

    // Compound parse (PC-5c): '100g' with quantity 1 -> 100 g total;
    // '2litre' with quantity 1 -> 2 liters total. Round to 2 decimals after
    // the multiply — IEEE-754 echoes like 0.29*100 -> 28.999999999999996
    // must never reach a rendered string (quantity is NUMERIC(10,2)).
    let total = quantity;
    const compound = u.match(COMPOUND_UNIT_RE);
    if (compound !== null) {
        const rest = compound[2].trim();
        if (rest !== '') {
            const scale = Number(compound[1]);
            if (Number.isFinite(scale)) {
                total = Math.round(quantity * scale * 100) / 100;
                u = rest;
            }
        }
    }

    u = UNIT_ALIAS[u] ?? u;

    // Grams branch (PC-6): 250-multiples fold to the kg register; every
    // other gram quantity renders "N గ్రాములు" (Western digits) in Telugu
    // and "N g" in the en-IN decimal register.
    if (u === 'g') {
        if (total >= 250 && total % 250 === 0) {
            return formatMeasureQuantity(total / 1000, 'kg', loc);
        }
        if (loc === 'te') return `${total} గ్రాములు`;
        return `${total} g`;
    }

    // Milliliters branch (E-4 corrected rule): 250 ml and 500 ml fold to the
    // Telugu liter measure words; all other ml quantities stay Latin.
    if (u === 'ml') {
        if (total === 250) return formatMeasureQuantity(0.25, 'liter', loc);
        if (total === 500) return formatMeasureQuantity(0.5, 'liter', loc);
        return `${total} ml`;
    }

    // Dozen branch: Latin-stable count unit (register decision on record).
    if (u === 'dozen') {
        return `${total} dozen`;
    }

    return formatMeasureQuantity(total, u, loc);
}

// ─── Title synthesis ──────────────────────────────────────────────────────

function resolveBaseName(product: ProductTitleInput, loc: MeasureLocale): string {
    const name = (product?.name ?? '').trim();
    if (loc === 'te') {
        const telugu = (product?.name_telugu ?? '').trim();
        return telugu !== '' ? telugu : name;
    }
    return name;
}

/**
 * Synthesizes the localized, user-facing variant title.
 *
 *   formatVariantTitle({name:'Tomato', name_telugu:'టమాట'},
 *                      {title:'', unit:'kg', quantity:0.25}, 'te')
 *     === 'టమాట (పావు కిలో)'
 *
 * Post-PC-7, backfilled sentinel titles are stored as '' and every empty or
 * sentinel title resolves through the measure phrase above. The output never
 * contains a phantom "()" and never nests parentheses.
 */
export function formatVariantTitle(
    product: ProductTitleInput,
    variant: VariantTitleInput,
    locale?: string | null,
): string {
    const loc = narrowLocale(locale);
    const base = resolveBaseName(product, loc);

    const rawTitle = (variant?.title ?? '').trim();
    let qualifier: string;

    if (rawTitle !== '' && !isUnitSentinel(rawTitle)) {
        // Qualitative variant name: fold its own parentheses to spaces so the
        // single re-wrap below can never produce nested/doubled parens.
        qualifier = rawTitle.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
    } else {
        // Number('') === 0 in JS — an empty/whitespace quantity string must be
        // treated as absent, not as zero, or a phantom "0 కిలోలు" renders.
        const rawQty = variant?.quantity ?? null;
        const qtyText = rawQty == null ? '' : String(rawQty).trim();
        const parsedQty = qtyText === '' ? NaN : Number(qtyText);
        qualifier = resolveMeasurePhrase(parsedQty, variant?.unit, loc);
    }

    if (qualifier === '') return base;
    const wrapped = `(${qualifier})`;
    return base === '' ? wrapped : `${base} ${wrapped}`;
}
