# ⚠️ AUDIT STATUS NOTE (2026-09-03, adversarial round 7)

**This file is an INSTRUCTION DOCUMENT, not applied code.** I18N-9 / I18N-21
remain OPEN until the steps below are executed and `npx tsc --noEmit` passes
in the affected app. Verified anchors (feat/phase-6-compliance @ 425282d):
`CheckoutModal.tsx` exists and is 100% hardcoded English (no `useTranslation`
matches); `react-i18next@^17.0.11` IS installed in JayeoneOS-Native;
`i18next` is NOT installed in JayeoneOS-Customer (all three claims TRUE).

NOTE: this is the DETAILED split version and is kept because its middleware
guidance is composition-safe (B.7 wraps, never overwrites, the existing
security middleware). The bundle's combined short variant
(`I18N-9-21-customer-storefront-i18n.md`) instructed readers to CREATE
`src/middleware.ts` fresh — which would have OVERWRITTEN the file that
re-exports the security proxy (`middleware.ts` → `./proxy`). That hazardous
duplicate is NOT shipped in the corrected bundle.

---

# 🔐 SECURITY FIX (I18N-9): Customer Checkout i18n

**Severity:** P0
**App:** `apps/JayeoneOS-Customer`
**Bug:** Customer checkout (`CheckoutModal.tsx`) is 100% hardcoded English. No `react-i18next` dependency, no `i18n/index.ts`, no currency formatter. Indian Telugu-speaking customers see English-only strings and an un-formatted `₹{total + 10}` template literal that ignores locale grouping.

---

## 1. Install steps (run inside `apps/JayeoneOS-Customer`)

```bash
cd apps/JayeoneOS-Customer
npm install i18next@^24 react-i18next@^15
```

The app already ships `react@19.2.5` / `react-dom@19.2.5` and Vite 8 — both are compatible with `react-i18next@15`.

Add the deps to `package.json` manually if you prefer:

```jsonc
{
  "dependencies": {
    // …existing…
    "i18next": "^24.2.0",
    "react-i18next": "^15.0.0"
  }
}
```

---

## 2. Create `src/i18n/index.ts` — minimal Telugu + English bundles for checkout

Path: `apps/JayeoneOS-Customer/src/i18n/index.ts`

```ts
// 🔐 SECURITY FIX (I18N-9): Customer app i18n bootstrap.
// Minimal Telugu + English bundles for the checkout flow.
// Telugu (te-IN) is the primary farmer-facing locale for the
// Narpala cluster; English (en-IN) is the fallback.

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const enCheckout = {
  checkout: {
    title: 'Direct Checkout',
    label_name: 'Your Full Name',
    name_placeholder: 'e.g. Kranthi Kumar',
    label_phone: 'WhatsApp Number',
    phone_placeholder: '+91 98765 43210',
    label_address: 'Delivery Address',
    address_placeholder: 'Street, Area, Landmark...',
    tip_label: 'Farmer Support Tip',
    tip_sublabel: 'Auto-applied for trace maintenance',
    cta_opening: 'Opening Payment...',
    cta_pay: 'Pay {{amount}} · Proceed',
    error_prefix: '⚠️ {{error}}',
    items_one: '{{count}} item',
    items_other: '{{count}} items',
  },
};

const teCheckout = {
  checkout: {
    title: 'నేరుగా చెల్లింపు',
    label_name: 'మీ పూర్తి పేరు',
    name_placeholder: 'ఉదా. క్రాంతి కుమార్',
    label_phone: 'వాట్సాప్ నంబర్',
    phone_placeholder: '+91 98765 43210',
    label_address: 'డెలివరీ చిరునామా',
    address_placeholder: 'వీధి, ప్రాంతం, ల్యాండ్‌మార్క్...',
    tip_label: 'రైతు మద్దతు టిప్',
    tip_sublabel: 'ట్రేస్ నిర్వహణ కోసం ఆటో-అప్లై',
    cta_opening: 'చెల్లింపు తెరుస్తోంది...',
    cta_pay: '{{amount}} చెల్లించండి · కొనసాగండి',
    error_prefix: '⚠️ {{error}}',
    // i18next plural rules: te-IN follows the same one/other split as en-IN.
    items_one: '{{count}} అంశం',
    items_other: '{{count}} అంశాలు',
  },
};

export const SUPPORTED_LOCALES = ['te-IN', 'en-IN'] as const;
export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

/**
 * Detects the customer's preferred locale from, in order:
 *   1. localStorage['jayeone.locale']  (explicit user choice)
 *   2. navigator.language              (browser preference)
 *   3. fallback 'te-IN'                (cluster default)
 */
export function detectLocale(): AppLocale {
  if (typeof window === 'undefined') return 'te-IN';

  const stored = window.localStorage.getItem('jayeone.locale');
  if (stored === 'te-IN' || stored === 'en-IN') return stored;

  const nav = (navigator.language || 'te-IN').toLowerCase();
  if (nav.startsWith('te')) return 'te-IN';
  return 'en-IN';
}

i18n.use(initReactI18next).init({
  resources: {
    'en-IN': { translation: enCheckout },
    'te-IN': { translation: teCheckout },
  },
  lng: detectLocale(),
  fallbackLng: 'en-IN',
  interpolation: {
    escapeValue: false, // React already escapes values
  },
  returnNull: false,
});

export default i18n;
```

---

## 3. Wrap `main.tsx` so the i18n instance is initialized before React mounts

Path: `apps/JayeoneOS-Customer/src/main.tsx`

```tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
// 🔐 SECURITY FIX (I18N-9): Initialize i18n before App mounts.
// Side-effect import runs i18n.use(initReactI18next).init(...)
// synchronously so useTranslation() in child components is ready.
import './i18n/index'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
```

---

## 4. Currency formatter — `Intl.NumberFormat('te-IN', { style: 'currency', currency: 'INR' })`

Add a tiny helper next to the i18n module so every money-rendering
component uses the same locale-aware formatter. Re-creating the
`NumberFormat` instance per render is fine; V8 caches the underlying ICU
data after first use.

Path: `apps/JayeoneOS-Customer/src/i18n/format-currency.ts`

```ts
// 🔐 SECURITY FIX (I18N-9): Locale-aware INR currency formatting.
// Uses native Intl.NumberFormat — zero deps, Unicode CLDR data baked
// into V8/Hermes. Returns "₹1,234" for en-IN, "₹1,234" for te-IN
// (Telugu uses Western digits per Indian numbering system grouping).
//
// Input is always in whole rupees (not paise) to match how the
// customer app's `total` prop is modeled in CheckoutModal.

export function formatINR(rupees: number, locale: 'te-IN' | 'en-IN' = 'te-IN'): string {
  // Intl handles the ₹ symbol, digit grouping (1,00,000 Indian style),
  // and decimal precision (0 for whole-rupee checkout totals).
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(rupees);
}
```

---

## 5. Refactor `CheckoutModal.tsx` to use `useTranslation` + `formatINR` + plural rules

Full replacement for `apps/JayeoneOS-Customer/src/components/CheckoutModal.tsx`:

```tsx
import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
// 🔐 SECURITY FIX (I18N-9): locale-aware INR formatting.
import { formatINR } from '../i18n/format-currency';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  checkoutData: { name: string; phone: string; address: string };
  setCheckoutData: (data: { name: string; phone: string; address: string }) => void;
  isCheckingOut: boolean;
  onCheckout: () => void;
  total: number;             // rupees (whole)
  itemCount?: number;        // for pluralized item count
  checkoutError: string | null;
}

const FARMER_TIP_RUPEES = 10;

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  checkoutData,
  setCheckoutData,
  isCheckingOut,
  onCheckout,
  total,
  itemCount,
  checkoutError
}) => {
  // 🔐 SECURITY FIX (I18N-9): pull t() + i18n.language from context.
  // `t` returns the right bundle (te-IN or en-IN) for every visible string.
  const { t, i18n } = useTranslation();
  const locale = (i18n.language as 'te-IN' | 'en-IN') || 'te-IN';

  // Locale-aware INR formatting — no more raw `₹{total + 10}` template.
  const grandTotal = total + FARMER_TIP_RUPEES;
  const grandTotalFormatted = formatINR(grandTotal, locale);
  const tipFormatted = formatINR(FARMER_TIP_RUPEES, locale);

  // i18next plural rules: items_one / items_other auto-selected from count.
  const itemCountLabel =
    typeof itemCount === 'number'
      ? t('checkout.items', { count: itemCount })
      : null;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-stone-900/80 backdrop-blur-sm"
          />
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            className="relative w-full max-w-lg bg-white rounded-t-[2.5rem] sm:rounded-[2.5rem] px-8 pt-8 pb-[max(2rem,env(safe-area-inset-bottom,0px))] space-y-6 shadow-2xl"
          >
            <div className="flex justify-between items-center">
              <h2 className="text-2xl font-black tracking-tight text-stone-900">
                {t('checkout.title')}
              </h2>
              <button
                onClick={onClose}
                aria-label="close"
                className="p-2 bg-stone-100 rounded-full text-stone-400 hover:text-stone-900"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-stone-400">
                  {t('checkout.label_name')}
                </label>
                <input
                  type="text"
                  placeholder={t('checkout.name_placeholder')}
                  className="w-full px-5 py-4 bg-stone-50 border border-stone-100 rounded-2xl focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                  value={checkoutData.name}
                  onChange={e => setCheckoutData({ ...checkoutData, name: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-stone-400">
                  {t('checkout.label_phone')}
                </label>
                <input
                  type="tel"
                  placeholder={t('checkout.phone_placeholder')}
                  className="w-full px-5 py-4 bg-stone-50 border border-stone-100 rounded-2xl focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
                  value={checkoutData.phone}
                  onChange={e => setCheckoutData({ ...checkoutData, phone: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-stone-400">
                  {t('checkout.label_address')}
                </label>
                <textarea
                  placeholder={t('checkout.address_placeholder')}
                  rows={3}
                  className="w-full px-5 py-4 bg-stone-50 border border-stone-100 rounded-2xl focus:ring-2 focus:ring-emerald-500 outline-none transition-all resize-none"
                  value={checkoutData.address}
                  onChange={e => setCheckoutData({ ...checkoutData, address: e.target.value })}
                />
              </div>
            </div>

            <div className="bg-emerald-50 rounded-2xl p-4 flex justify-between items-center border border-emerald-100">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600">
                  {t('checkout.tip_label')}
                </p>
                <p className="text-xs text-emerald-700 font-medium">
                  {t('checkout.tip_sublabel')}
                </p>
              </div>
              <p className="font-bold text-emerald-900">{tipFormatted}</p>
            </div>

            {itemCountLabel && (
              <p className="text-[11px] text-stone-500 font-medium" data-testid="item-count">
                {itemCountLabel}
              </p>
            )}

            {checkoutError && (
              <div
                role="alert"
                className="px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 font-medium"
              >
                {t('checkout.error_prefix', { error: checkoutError })}
              </div>
            )}

            <button
              disabled={isCheckingOut}
              onClick={onCheckout}
              className="w-full bg-stone-900 text-white rounded-2xl py-5 font-black uppercase tracking-widest hover:bg-stone-800 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-xl shadow-stone-900/20 flex items-center justify-center gap-3"
            >
              {isCheckingOut ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  {t('checkout.cta_opening')}
                </>
              ) : (
                <>
                  {t('checkout.cta_pay', { amount: grandTotalFormatted })}
                </>
              )}
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
```

---

## 6. Pluralization rules — why this is correct

`i18next` follows the [Unicode CLDR plural categories](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html).

| Locale | Categories | Example |
|--------|------------|---------|
| `en-IN` | `one`, `other` | `1 item` / `0 items` / `2 items` |
| `te-IN` | `one`, `other` | `1 అంశం` / `0 అంశాలు` / `2 అంశాలు` |

By naming keys `items_one` and `items_other`, `i18next` automatically selects the right key based on the `count` interpolation variable. **Never** hand-roll `count === 1 ? '...' : '...'` — that bypasses CLDR and breaks for languages with `few`/`many` categories (Russian, Arabic) when we add them.

---

## 7. Verification checklist

- [ ] `npm install i18next react-i18next` ran without errors
- [ ] `src/i18n/index.ts` exists and is imported from `main.tsx`
- [ ] `src/i18n/format-currency.ts` exists
- [ ] `CheckoutModal.tsx` uses `useTranslation()` + `formatINR()` — zero remaining English literals
- [ ] Switching `localStorage['jayeone.locale'] = 'en-IN'` reloads English UI
- [ ] Switching `localStorage['jayeone.locale'] = 'te-IN'` reloads Telugu UI
- [ ] Currency renders as `₹1,234` (Indian grouping) on both locales
- [ ] `itemCount={1}` renders "1 item" / "1 అంశం"
- [ ] `itemCount={0}` renders "0 items" / "0 అంశాలు"
- [ ] `npm run typecheck` and `npm run lint -- --max-warnings=0` both pass

---

## 8. Second-order risks addressed

1. **Bundle size** — `i18next` core is ~10 kB gzipped + `react-i18next` ~3 kB. Worth it for legal accessibility (Telugu is the cluster's primary spoken language).
2. **Flash of untranslated English on first paint** — solved by importing `./i18n/index` synchronously in `main.tsx` *before* `App`. `initReactI18next.init()` is sync when resources are bundled (not loaded via HTTP backend), so `useTranslation()` always returns ready state on mount.
3. **Customer changing language mid-flow** — `i18n.changeLanguage('en-IN')` re-renders all `useTranslation()` consumers automatically. No state plumbing needed.
4. **Currency mismatch with backend** — backend sends paise; the customer app's `total` prop is already in whole rupees (per existing contract). `formatINR` does no conversion — it only formats. Add a `paiseToRupees` helper at the API boundary if a future route starts sending paise.
5. **Telugu glyph rendering on Android WebView** — ensure `@fontsource/outfit` (already in deps) has Telugu fallback. If not, add `@fontsource/noto-sans-telugu` as a separate weight to avoid tofu boxes.
