/**
 * Step 2 Phase 2 — Variant Presentation: formatVariantTitle battery (O-4).
 * (Issue #103; r207 PC-1..PC-7, r208 §1, r209 Part C/D + erratum E-4.)
 *
 * WIRING PROOF (PC-3): every import below goes through the PACKAGE NAME
 * '@jayeone/shared-logic', which jest.config.js maps to
 * src/__tests__/__mocks__/shared-logic.ts — the mock re-exports the REAL
 * module source. Removing the mock's variant-title re-export line makes this
 * battery fail with a missing-export signature (r209 Part D leg 4).
 *
 * COVERAGE (the 6 PC-1 assertion classes):
 *   1. All 20 §3 Rythu Bazar / Santha register values, end-to-end.
 *   2. Sentinel handling incl. compound tokens ('100g', '2litre').
 *   3. Decimal fallbacks for non-dyadic quantities (3.25 / 10.5 kg).
 *   4. ADV-1 g/ml normalization (250 g -> పావు కిలో, 500 ml -> అర లీటరు).
 *   5. Grams rendering: non-250-multiple grams -> "N గ్రాములు" (100/300/450).
 *   6. Locale narrowing: ta/kn/fr/non-Indic -> 'en'; absent/empty -> 'te';
 *      'TE'/'te-IN' -> 'te' (PC-4; the r209 S-1 seeded-defect red cases).
 *
 * SINGLE-SOURCING (PC-5b): asserts set-equality between the runtime
 * SENTINEL_UNIT_TOKENS export and the PC-7 migration IN-list, plus the
 * twin-SHA integrity of the dual migration trees.
 */

import * as fs from 'fs';
import * as path from 'path';
import {
    formatVariantTitle,
    narrowLocale,
    isUnitSentinel,
    SENTINEL_UNIT_TOKENS,
    formatMeasureQuantity,
} from '@jayeone/shared-logic';

const P_TE = { name: 'Tomato', name_telugu: 'టమాట' };
const P_EN_ONLY = { name: 'Tomato' };

describe('Phase-2 O-4 class 1: the 20 §3 Rythu Bazar / Santha register values (end-to-end)', () => {
    it('renders the nine kg-register values through formatVariantTitle', () => {
        expect(formatVariantTitle(P_TE, { title: '', unit: 'kg', quantity: 0.25 }, 'te')).toBe('టమాట (పావు కిలో)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'kg', quantity: 0.5 }, 'te')).toBe('టమాట (అర కిలో)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'kg', quantity: 0.75 }, 'te')).toBe('టమాట (750 గ్రాములు)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'kg', quantity: 1 }, 'te')).toBe('టమాట (1 కిలో)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'kg', quantity: 1.25 }, 'te')).toBe('టమాట (కిలో పావు)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'kg', quantity: 1.5 }, 'te')).toBe('టమాట (ఒకటిన్నర కిలో)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'kg', quantity: 1.75 }, 'te')).toBe('టమాట (కిలో ముప్పావు)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'kg', quantity: 2 }, 'te')).toBe('టమాట (2 కిలోలు)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'kg', quantity: 2.5 }, 'te')).toBe('టమాట (రెండున్నర కిలోలు)');
    });

    it('renders the six count-unit values (bunch / piece / box)', () => {
        expect(formatVariantTitle(P_TE, { title: '', unit: 'bunch', quantity: 1 }, 'te')).toBe('టమాట (1 కట్ట)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'bunch', quantity: 3 }, 'te')).toBe('టమాట (3 కట్టలు)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'piece', quantity: 1 }, 'te')).toBe('టమాట (1 కాయ)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'piece', quantity: 4 }, 'te')).toBe('టమాట (4 కాయలు)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'box', quantity: 1 }, 'te')).toBe('టమాట (1 డబ్బా)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'box', quantity: 2 }, 'te')).toBe('టమాట (2 డబ్బాలు)');
    });

    it('renders the five liter-register values — పావు లీటరు is the first-ever jest pin (r209 PC-1)', () => {
        expect(formatMeasureQuantity(0.25, 'liter')).toBe('పావు లీటరు');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'liter', quantity: 0.25 }, 'te')).toBe('టమాట (పావు లీటరు)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'liter', quantity: 0.5 }, 'te')).toBe('టమాట (అర లీటరు)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'liter', quantity: 0.75 }, 'te')).toBe('టమాట (750 ml)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'liter', quantity: 1 }, 'te')).toBe('టమాట (1 లీటరు)');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'liter', quantity: 1.5 }, 'te')).toBe('టమాట (ఒకటిన్నర లీటరు)');
    });
});

describe('Phase-2 O-4 class 4: ADV-1 g/ml normalization folds', () => {
    it('folds 250-multiple grams into the Telugu kg register', () => {
        expect(formatVariantTitle(P_TE, { unit: 'g', quantity: 250 }, 'te')).toBe('టమాట (పావు కిలో)');
        expect(formatVariantTitle(P_TE, { unit: 'g', quantity: 500 }, 'te')).toBe('టమాట (అర కిలో)');
        expect(formatVariantTitle(P_TE, { unit: 'g', quantity: 750 }, 'te')).toBe('టమాట (750 గ్రాములు)');
        expect(formatVariantTitle(P_TE, { unit: 'g', quantity: 1000 }, 'te')).toBe('టమాట (1 కిలో)');
    });

    it('folds 250 ml / 500 ml to the Telugu liter words; other ml stays Latin (E-4 corrected rule)', () => {
        expect(formatVariantTitle(P_TE, { unit: 'ml', quantity: 250 }, 'te')).toBe('టమాట (పావు లీటరు)');
        expect(formatVariantTitle(P_TE, { unit: 'ml', quantity: 500 }, 'te')).toBe('టమాట (అర లీటరు)');
        expect(formatVariantTitle(P_TE, { unit: 'ml', quantity: 750 }, 'te')).toBe('టమాట (750 ml)');
        expect(formatVariantTitle(P_TE, { unit: 'ml', quantity: 300 }, 'te')).toBe('టమాట (300 ml)');
    });
});

describe('Phase-2 O-4 class 5: grams rendering (PC-6)', () => {
    it('renders non-250-multiple grams as "N గ్రాములు" with Western digits', () => {
        expect(formatVariantTitle(P_TE, { unit: 'g', quantity: 100 }, 'te')).toBe('టమాట (100 గ్రాములు)');
        expect(formatVariantTitle(P_TE, { unit: 'g', quantity: 300 }, 'te')).toBe('టమాట (300 గ్రాములు)');
        expect(formatVariantTitle(P_TE, { unit: 'g', quantity: 450 }, 'te')).toBe('టమాట (450 గ్రాములు)');
        expect(formatVariantTitle(P_TE, { unit: 'g', quantity: 150 }, 'te')).toBe('టమాట (150 గ్రాములు)');
    });

    it('renders grams in the en-IN decimal register', () => {
        expect(formatVariantTitle(P_EN_ONLY, { unit: 'g', quantity: 100 }, 'en')).toBe('Tomato (100 g)');
        expect(formatVariantTitle(P_EN_ONLY, { unit: 'g', quantity: 250 }, 'en')).toBe('Tomato (250 g)');
    });
});

describe('Phase-2 O-4 class 2: sentinel detection & retitle semantics (PC-5)', () => {
    it('treats unit echoes as sentinels and synthesizes from (quantity, unit) instead', () => {
        expect(formatVariantTitle(P_TE, { title: 'kg', unit: 'kg', quantity: 0.25 }, 'te')).toBe('టమాట (పావు కిలో)');
        expect(formatVariantTitle(P_TE, { title: '1 unit', unit: 'piece', quantity: 4 }, 'te')).toBe('టమాట (4 కాయలు)');
        expect(formatVariantTitle(P_TE, { title: 'కిలో', unit: 'kg', quantity: 2 }, 'te')).toBe('టమాట (2 కిలోలు)');
        expect(formatVariantTitle(P_TE, { title: 'dozen', unit: 'dozen', quantity: 2 }, 'te')).toBe('టమాట (2 dozen)');
    });

    it('pre-treatment pipeline catches parenthesized, dotted, compound and cased sentinels (E-6 order)', () => {
        expect(isUnitSentinel('kg')).toBe(true);
        expect(isUnitSentinel('(kg)')).toBe(true);
        expect(isUnitSentinel('kg.')).toBe(true);
        expect(isUnitSentinel('100g')).toBe(true);
        expect(isUnitSentinel('2litre')).toBe(true);
        expect(isUnitSentinel('1 unit')).toBe(true);
        expect(isUnitSentinel('KG')).toBe(true);
        expect(isUnitSentinel('Dozen')).toBe(true);
        expect(isUnitSentinel('పూసలు')).toBe(true);
        expect(isUnitSentinel('(100g)')).toBe(true);
        expect(isUnitSentinel('')).toBe(false);
        expect(isUnitSentinel('Premium')).toBe(false);
        expect(isUnitSentinel('Jumbo Pack')).toBe(false);
        expect(isUnitSentinel('250')).toBe(false);
    });

    it('preserves genuine qualitative titles verbatim', () => {
        expect(formatVariantTitle(P_TE, { title: 'Premium', unit: 'kg', quantity: 0.25 }, 'te')).toBe('టమాట (Premium)');
        expect(formatVariantTitle(P_EN_ONLY, { title: 'Jumbo Pack', unit: 'box', quantity: 1 }, 'en')).toBe('Tomato (Jumbo Pack)');
    });
});

describe('Phase-2 O-4 class 2b: render-side unit normalization (PC-5c — ListingPortal live spellings)', () => {
    it('normalizes the litre family before delegating to formatMeasureQuantity', () => {
        expect(formatVariantTitle(P_TE, { unit: 'litre', quantity: 0.5 }, 'te')).toBe('టమాట (అర లీటరు)');
        expect(formatVariantTitle(P_TE, { unit: 'litres', quantity: 2 }, 'te')).toBe('టమాట (2 లీటర్లు)');
        expect(formatVariantTitle(P_TE, { unit: 'ltr', quantity: 1 }, 'te')).toBe('టమాట (1 లీటరు)');
        expect(formatVariantTitle(P_TE, { unit: 'milliliters', quantity: 750 }, 'te')).toBe('టమాట (750 ml)');
    });

    it('parses compound units by multiplying the embedded scale (100g / 2litre)', () => {
        expect(formatVariantTitle(P_TE, { unit: '100g', quantity: 1 }, 'te')).toBe('టమాట (100 గ్రాములు)');
        expect(formatVariantTitle(P_TE, { unit: '100g', quantity: 2 }, 'te')).toBe('టమాట (200 గ్రాములు)');
        expect(formatVariantTitle(P_TE, { unit: '2litre', quantity: 1 }, 'te')).toBe('టమాట (2 లీటర్లు)');
        // Seat δ P2-1 regression pin: IEEE-754 echoes must never render
        // (0.29 * 100 === 28.999999999999996 in raw JS arithmetic).
        expect(formatVariantTitle(P_TE, { unit: '100g', quantity: 0.29 }, 'te')).toBe('టమాట (29 గ్రాములు)');
        expect(formatVariantTitle(P_TE, { unit: '100g', quantity: 0.07 }, 'te')).toBe('టమాట (7 గ్రాములు)');
    });

    it('renders dozen as a Latin-stable count unit (register decision on record — no fabricated డజన్లు)', () => {
        expect(formatVariantTitle(P_TE, { unit: 'dozen', quantity: 2 }, 'te')).toBe('టమాట (2 dozen)');
        expect(formatVariantTitle(P_TE, { unit: 'Dozen', quantity: 1 }, 'te')).toBe('టమాట (1 dozen)');
        expect(formatVariantTitle(P_EN_ONLY, { unit: 'dozen', quantity: 3 }, 'en')).toBe('Tomato (3 dozen)');
    });

    it('case-normalizes unit spellings (PC-5a — SQL LOWER() parity)', () => {
        expect(formatVariantTitle(P_TE, { unit: 'KG', quantity: 2.5 }, 'te')).toBe('టమాట (రెండున్నర కిలోలు)');
        expect(formatVariantTitle(P_TE, { unit: 'Litre', quantity: 0.5 }, 'te')).toBe('టమాట (అర లీటరు)');
    });
});

describe('Phase-2 O-4 class 3: decimal fallbacks for non-dyadic quantities', () => {
    it('renders non-dyadic kg as decimals in the Telugu register', () => {
        expect(formatVariantTitle(P_TE, { unit: 'kg', quantity: 3.25 }, 'te')).toBe('టమాట (3.25 కిలోలు)');
        expect(formatVariantTitle(P_TE, { unit: 'kg', quantity: 10.5 }, 'te')).toBe('టమాట (10.5 కిలోలు)');
    });

    it('renders the same quantities in the en decimal register', () => {
        expect(formatVariantTitle(P_EN_ONLY, { unit: 'kg', quantity: 3.25 }, 'en')).toBe('Tomato (3.25 kg)');
    });
});

describe('Phase-2 O-4 class 6: locale narrowing (PC-4 — the S-1 red cases)', () => {
    it('narrows BCP-47 tags, case-normalizes, and defaults empties to te', () => {
        expect(narrowLocale('te')).toBe('te');
        expect(narrowLocale('TE')).toBe('te');
        expect(narrowLocale('te-IN')).toBe('te');
        expect(narrowLocale('te_IN')).toBe('te');
        expect(narrowLocale('hi')).toBe('hi');
        expect(narrowLocale('en-US')).toBe('en');
        expect(narrowLocale('')).toBe('te');
        expect(narrowLocale(undefined)).toBe('te');
        expect(narrowLocale(null)).toBe('te');
        expect(narrowLocale('  ')).toBe('te');
    });

    it('maps present-but-unmappable locales to the en decimal register — never Telugu script', () => {
        expect(narrowLocale('ta')).toBe('en');
        expect(narrowLocale('kn')).toBe('en');
        expect(narrowLocale('fr')).toBe('en');
        expect(narrowLocale('ml')).toBe('en');
    });

    it('renders unmappable locales end-to-end in the en decimal register (r209 Part D S-1 evidence shape)', () => {
        // Expected "2.5 kg" | Received "రెండున్నర కిలోలు" when the defect is seeded.
        expect(formatVariantTitle(P_TE, { unit: 'kg', quantity: 2.5 }, 'ta')).toBe('Tomato (2.5 kg)');
        expect(formatVariantTitle(P_TE, { unit: 'kg', quantity: 2.5 }, 'kn')).toBe('Tomato (2.5 kg)');
        expect(formatVariantTitle(P_TE, { unit: 'kg', quantity: 2.5 }, 'fr')).toBe('Tomato (2.5 kg)');
        expect(formatVariantTitle(P_TE, { unit: 'kg', quantity: 0.25 }, 'ta')).toBe('Tomato (250 g)');
    });

    it('renders the en-IN decimal register end-to-end (E-4: sub-1 renders as grams/ml)', () => {
        expect(formatVariantTitle(P_EN_ONLY, { unit: 'kg', quantity: 0.25 }, 'en')).toBe('Tomato (250 g)');
        expect(formatVariantTitle(P_EN_ONLY, { unit: 'kg', quantity: 0.5 }, 'en')).toBe('Tomato (500 g)');
        expect(formatVariantTitle(P_EN_ONLY, { unit: 'liter', quantity: 0.75 }, 'en')).toBe('Tomato (750 ml)');
        expect(formatVariantTitle(P_EN_ONLY, { unit: 'liter', quantity: 0.5 }, 'en')).toBe('Tomato (500 ml)');
    });

    it('keeps hi whitelisted and renders the Hindi fraction system', () => {
        expect(formatVariantTitle(P_EN_ONLY, { unit: 'kg', quantity: 0.25 }, 'hi')).toBe('Tomato (पाव किलो)');
        expect(formatVariantTitle(P_EN_ONLY, { unit: 'kg', quantity: 1.5 }, 'hi')).toBe('Tomato (डेढ़ किलो)');
    });

    it('defaults absent locale to te (store default) and te uses name_telugu with name fallback', () => {
        expect(formatVariantTitle(P_TE, { unit: 'kg', quantity: 0.25 })).toBe('టమాట (పావు కిలో)');
        expect(formatVariantTitle({ name: 'Tomato', name_telugu: null }, { unit: 'kg', quantity: 0.25 }, 'te')).toBe('Tomato (పావు కిలో)');
        // en never consults name_telugu (name is the base column — r207 advisory)
        expect(formatVariantTitle({ name: 'Tomato', name_telugu: 'టమాట' }, { unit: 'kg', quantity: 2.5 }, 'en')).toBe('Tomato (2.5 kg)');
    });
});

describe('Phase-2 O-4 hygiene: title synthesis shape guarantees', () => {
    it('emits zero phantom "()" when no qualifier is producible', () => {
        expect(formatVariantTitle(P_TE, { title: '', unit: null, quantity: null }, 'te')).toBe('టమాట');
        expect(formatVariantTitle(P_TE, { title: 'kg', unit: null, quantity: null }, 'te')).toBe('టమాట');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'kg', quantity: 'not-a-number' }, 'te')).toBe('టమాట');
        expect(formatVariantTitle(P_TE, { title: '', unit: 'kg', quantity: '' }, 'te')).toBe('టమాట');
    });

    it('emits zero nested/double parentheses regardless of input shapes', () => {
        expect(formatVariantTitle(P_TE, { title: 'Premium (Organic)', unit: 'kg', quantity: 1 }, 'te')).toBe('టమాట (Premium Organic)');
        expect(formatVariantTitle(P_TE, { title: '(పెద్ద కాయలు)', unit: 'piece', quantity: 4 }, 'te')).toBe('టమాట (పెద్ద కాయలు)');
        const out = formatVariantTitle({ name: 'Bhindi (Okra)', name_telugu: 'బెండకాయ' }, { unit: 'g', quantity: 450 }, 'te');
        expect(out).toBe('బెండకాయ (450 గ్రాములు)');
        expect(out.includes('((')).toBe(false);
        expect(out.includes('))')).toBe(false);
        expect(out.includes('()')).toBe(false);
    });

    it('accepts quantity as number or numeric string (VariantTitleInput contract)', () => {
        expect(formatVariantTitle(P_TE, { unit: 'kg', quantity: '0.25' }, 'te')).toBe('టమాట (పావు కిలో)');
        expect(formatVariantTitle(P_TE, { unit: 'kg', quantity: '2.5' }, 'te')).toBe('టమాట (రెండున్నర కిలోలు)');
    });
});

describe('Phase-2 O-4 single-sourcing: SENTINEL_UNIT_TOKENS ↔ PC-7 migration parity (PC-5b)', () => {
    const REPO_ROOT = path.join(__dirname, '..', '..', '..', '..', '..');
    const MIGRATION_ROOT = path.join(REPO_ROOT, 'supabase', 'migrations', '20261024000001_retitle_variant_sentinels.sql');
    const MIGRATION_MIRROR = path.join(REPO_ROOT, 'apps', 'os-gateway', 'supabase', 'migrations', '20261024000001_retitle_variant_sentinels.sql');

    it('exports exactly the 42-token whitelist', () => {
        expect(SENTINEL_UNIT_TOKENS.size).toBe(42);
        expect(SENTINEL_UNIT_TOKENS.has('ml')).toBe(true);
        expect(SENTINEL_UNIT_TOKENS.has('dozen')).toBe(true);
        expect(SENTINEL_UNIT_TOKENS.has('పూస')).toBe(true);
        expect(SENTINEL_UNIT_TOKENS.has('1 unit')).toBe(true);
    });

    it('is set-equal (case-normalized) with the PC-7 migration IN-list', () => {
        const sql = fs.readFileSync(MIGRATION_ROOT, 'utf-8');
        const inMatch = sql.match(/IN \(([\s\S]*?)\);/);
        expect(inMatch).not.toBeNull();
        const sqlTokens = new Set(
            inMatch![1]
                .split(',')
                .map((t) => t.trim().replace(/^'|'$/g, ''))
                .filter((t) => t.length > 0)
                .map((t) => t.toLowerCase()),
        );
        const runtimeTokens = new Set(Array.from(SENTINEL_UNIT_TOKENS).map((t) => t.toLowerCase()));
        expect(sqlTokens.size).toBe(42);
        expect(runtimeTokens).toEqual(sqlTokens);
    });

    it('keeps the dual migration trees byte-identical (twin-SHA)', () => {
        const rootBytes = fs.readFileSync(MIGRATION_ROOT);
        const mirrorBytes = fs.readFileSync(MIGRATION_MIRROR);
        expect(rootBytes.equals(mirrorBytes)).toBe(true);
    });
});
