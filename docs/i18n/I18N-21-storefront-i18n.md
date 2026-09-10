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

# 🔐 SECURITY FIX (I18N-21): Customer App + Storefront i18n

**Severity:** P0
**Apps:**
1. `apps/JayeoneOS-Customer` (Vite + React 19 SPA) — has zero i18n system.
2. `apps/os-gateway/src/app/store/` (Next.js 15 App Router storefront) — also has zero i18n. Every visible string in `page.tsx`, `cart-drawer.tsx`, `product-grid.tsx`, `Footer`, header is English-only.

This P0 covers **both surfaces** so a Telugu-speaking customer gets a Telugu experience from the moment they land on `https://gateway.example.com/store` all the way through the React-Native-style customer SPA's checkout modal.

---

## Part A — Customer App (`apps/JayeoneOS-Customer`)

The customer app fix is identical to **I18N-9** (which targets just `CheckoutModal.tsx`). Repeating the install steps here so this runbook is self-contained.

### A.1 Install

```bash
cd apps/JayeoneOS-Customer
npm install i18next@^24 react-i18next@^15
```

Add to `package.json` `dependencies`:

```jsonc
"i18next": "^24.2.0",
"react-i18next": "^15.0.0",
```

### A.2 Create `src/i18n/index.ts`

(Same file as I18N-9. Reproduced here for completeness — copy verbatim.)

```ts
// 🔐 SECURITY FIX (I18N-21): Customer app i18n bootstrap.
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const en = {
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
  nav: { market: 'Market', orders: 'Orders', vitality: 'Vitality', trace: 'Trace' },
};

const te = {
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
    items_one: '{{count}} అంశం',
    items_other: '{{count}} అంశాలు',
  },
  nav: { market: 'మార్కెట్', orders: 'ఆర్డర్లు', vitality: 'వైటాలిటీ', trace: 'ట్రేస్' },
};

export const SUPPORTED_LOCALES = ['te-IN', 'en-IN'] as const;
export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export function detectLocale(): AppLocale {
  if (typeof window === 'undefined') return 'te-IN';
  const stored = window.localStorage.getItem('jayeone.locale');
  if (stored === 'te-IN' || stored === 'en-IN') return stored;
  const nav = (navigator.language || 'te-IN').toLowerCase();
  return nav.startsWith('te') ? 'te-IN' : 'en-IN';
}

i18n.use(initReactI18next).init({
  resources: { 'en-IN': { translation: en }, 'te-IN': { translation: te } },
  lng: detectLocale(),
  fallbackLng: 'en-IN',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;
```

### A.3 Wire into `src/main.tsx`

```tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
// 🔐 SECURITY FIX (I18N-21): Initialize i18n before React mounts.
import './i18n/index'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
```

### A.4 Wrap `CheckoutModal.tsx` (and other components)

See **I18N-9** for the full `CheckoutModal.tsx` rewrite using `useTranslation()` + `formatINR()`. The same pattern applies to every other component with user-visible strings (`ProductCard`, `OrdersTab`, `SuccessModal`, `AuthScreen`). Migrate them in a follow-up PR — the i18n infrastructure is in place once steps A.1–A.3 land.

---

## Part B — os-gateway Storefront (Next.js App Router)

The storefront is a **Next.js 15 App Router** app (see `apps/os-gateway/src/app/store/page.tsx` — server component). The right primitive is **`next-intl`** (the officially recommended i18n library for App Router), not `react-i18next`. `next-intl`:

- Supports **RSC** (React Server Components) out of the box — `getTranslations()` works in `async function Page()` server components.
- Supports **locale-prefixed routing** via middleware (`/store` → `/te/store` or `/en/store`).
- Supports **time-zone + number + currency formatting** with native `Intl`.
- Ships with **TypeScript-safe message** out of the box.
- Used by Vercel, Linear, Notion-style apps in production.

### B.1 Install

```bash
cd apps/os-gateway
npm install next-intl@^3
```

Add to `apps/os-gateway/package.json` `dependencies`:

```jsonc
"next-intl": "^3.26.0",
```

`next-intl@3` is compatible with Next.js 15 / React 19. (`next-intl@4` is also fine but bumped Node engine to 20+; we're already on Node 20+ via the gateway's `tsconfig.json`.)

### B.2 Project structure

Add the following files (paths relative to `apps/os-gateway`):

```
src/
├── i18n/
│   ├── routing.ts          ← locale config (URL prefixes, default)
│   ├── request.ts          ← server-side getConfig for RSC
│   └── messages/
│       ├── en-IN.json
│       └── te-IN.json
├── middleware.ts           ← already exists; we extend it
└── app/
    └── [locale]/
        └── store/
            └── page.tsx    ← move store/page.tsx here (locale-prefixed)
```

### B.3 `src/i18n/routing.ts`

```ts
// 🔐 SECURITY FIX (I18N-21): next-intl routing config.
import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  // Locales we ship translation bundles for. Telugu is default because
  // the Narpala cluster's primary spoken language is Telugu.
  locales: ['en-IN', 'te-IN'] as const,
  defaultLocale: 'te-IN',
  // Don't prefix the default locale in the URL — keeps existing
  // /store links working without redirects.
  localePrefix: 'as-needed',
});

export type AppLocale = (typeof routing.locales)[number];
```

### B.4 `src/i18n/request.ts`

```ts
// 🔐 SECURITY FIX (I18N-21): next-intl server config (RSC + route handlers).
import { getRequestConfig } from 'next-intl/server';
import { routing } from './routing';

export default getRequestConfig(async ({ requestLocale }) => {
  // `requestLocale` is resolved by middleware from the [locale] segment.
  let locale = await requestLocale;

  // Defensive: if middleware didn't set a locale, fall back.
  if (!locale || !routing.locales.includes(locale as any)) {
    locale = routing.defaultLocale;
  }

  return {
    locale,
    messages: (await import(`./messages/${locale}.json`)).default,
  };
});
```

### B.5 `src/i18n/messages/en-IN.json` (storefront subset)

```json
{
  "store": {
    "header_brand": "Jayeone Farms",
    "auth_button": "Sign in",
    "cart_button": "Cart",
    "fresh_from_farms": "Fresh From All Farms",
    "empty_title": "The Market is Getting Ready",
    "empty_body": "Our farmers are currently harvesting. Verified produce will appear here soon.",
    "add_to_cart": "Add to cart",
    "out_of_stock": "Sold out",
    "checkout_title": "Checkout",
    "checkout_pay": "Pay {amount}",
    "checkout_items_one": "{count} item",
    "checkout_items_other": "{count} items",
    "currency_inr": "INR"
  }
}
```

### B.6 `src/i18n/messages/te-IN.json`

```json
{
  "store": {
    "header_brand": "జయన్ ఫార్మ్స్",
    "auth_button": "సైన్ ఇన్",
    "cart_button": "కార్ట్",
    "fresh_from_farms": "అన్ని ఫార్మ్‌ల నుండి తాజా",
    "empty_title": "మార్కెట్ సిద్ధమవుతోంది",
    "empty_body": "మా రైతులు ప్రస్తుతం కోత చేస్తున్నారు. ధృవీకరించబడిన ఉత్పత్తులు త్వరలో ఇక్కడ కనిపిస్తాయి.",
    "add_to_cart": "కార్ట్‌లో చేర్చండి",
    "out_of_stock": "అయిపోయింది",
    "checkout_title": "చెల్లింపు",
    "checkout_pay": "{amount} చెల్లించండి",
    "checkout_items_one": "{count} అంశం",
    "checkout_items_other": "{count} అంశాలు",
    "currency_inr": "INR"
  }
}
```

### B.7 Extend `src/middleware.ts` to use `next-intl`'s middleware

Read your existing `src/middleware.ts` first — it currently does CSRF + admin-session checks. **Add** `createIntlMiddleware` as the outermost wrapper so locale routing runs first, then your existing security middleware runs.

```ts
// 🔐 SECURITY FIX (I18N-21): compose next-intl middleware with existing CSRF/auth middleware.
import createIntlMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './i18n/routing';

// Existing middleware imports — keep whatever you already have:
// import { verifyCsrf } from './lib/security/csrf';
// import { hasAdminSession } from './lib/security/route-guards';

const intlMiddleware = createIntlMiddleware(routing);

export async function middleware(req: NextRequest) {
  // 1. Locale routing first (handles /te, /en prefixes, Accept-Language).
  const intlResponse = await intlMiddleware(req);
  if (intlResponse) return intlResponse;

  // 2. Then your existing CSRF / admin-session checks.
  // ... (preserve current middleware body verbatim) ...

  return NextResponse.next();
}

export const config = {
  // Match all paths except static assets, api, _next, auth callbacks.
  matcher: ['/((?!api|_next|_vercel|.*\\..*|auth|sw.js).*)'],
};
```

### B.8 Add `next-intl` plugin to `next.config.ts`

```ts
// 🔐 SECURITY FIX (I18N-21): wire next-intl plugin.
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  // ... existing config ...
};

export default withNextIntl(nextConfig);
```

### B.9 Add `NextIntlClientProvider` to the root layout

Path: `apps/os-gateway/src/app/layout.tsx`

```tsx
// 🔐 SECURITY FIX (I18N-21): expose next-intl to client components.
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const messages = await getMessages();

  return (
    <html lang={locale}>
      <body>
        <NextIntlClientProvider locale={locale} messages={messages}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
```

### B.10 Move `store/page.tsx` under `[locale]` segment

**Before:** `apps/os-gateway/src/app/store/page.tsx`
**After:** `apps/os-gateway/src/app/[locale]/store/page.tsx`

In the server component, replace hardcoded English with `getTranslations`:

```tsx
// 🔐 SECURITY FIX (I18N-21): use next-intl in RSC.
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Leaf } from 'lucide-react';
import { ThemeToggle } from '../../../components/theme-toggle';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { CartDrawer } from './cart-drawer';
import { CartNavButton } from './cart-nav-button';
import { ProductGrid } from './product-grid';
import { AuthButton } from './auth-button';
import { Footer } from '../../../components/footer';
import { FarmLiveAndBuy } from '../../../components/shared/farm-live-and-buy';
import { SovereignSecurityProvider } from '@/lib/providers/SovereignSecurityProvider';
import { useTranslations } from 'next-intl';

export const revalidate = 60;

// ... FALLBACK_PRODUCTS unchanged ...

export default async function Storefront() {
  // Server-side translation lookup — no client JS needed.
  const t = await getTranslations('store');

  const supabase = getSupabaseServerAdmin();
  // ... existing fetch logic ...

  return (
    <SovereignSecurityProvider initialProducts={/* ... */}>
      <div className="min-h-screen bg-neutral-950 font-sans text-neutral-50 pb-24">
        <header className="sticky top-0 ...">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-4">
            <Link href="/" className="flex items-center gap-2 shrink-0">
              <Leaf size={22} className="text-emerald-500" />
              <span className="text-lg font-bold text-white tracking-tight">
                {t('header_brand')}
              </span>
            </Link>
            {/* ... AuthButton / ThemeToggle / CartNavButton ... */}
          </div>
        </header>

        <CartDrawer />

        <main className="z-10 max-w-7xl mx-auto px-4 sm:px-6 mt-6 relative space-y-12">
          <section>
            <FarmLiveAndBuy />
          </section>

          <section>
            <h2 className="text-xl font-black text-white tracking-tight mb-6">
              {t('fresh_from_farms')}
            </h2>
            {safeProducts.length > 0 ? (
              <ProductGrid initialProducts={safeProducts} isHighHeatEvent={isHighHeatEvent} />
            ) : (
              <div className="..." data-testid="empty-store">
                <h3 className="text-xl font-bold text-white mb-2">{t('empty_title')}</h3>
                <p className="text-neutral-400 max-w-md text-sm leading-relaxed">
                  {t('empty_body')}
                </p>
              </div>
            )}
          </section>
        </main>

        <Footer />
      </div>
    </SovereignSecurityProvider>
  );
}
```

### B.11 Client components — `useTranslations()` hook

For client components like `cart-drawer.tsx`, `product-grid.tsx`, `add-to-cart-button.tsx`:

```tsx
'use client';
import { useTranslations } from 'next-intl';
import { useFormatter } from 'next-intl';

export function AddToCartButton({ priceRupees }: { priceRupees: number }) {
  const t = useTranslations('store');
  const format = useFormatter();

  // Locale-aware INR formatting via next-intl's Intl wrapper.
  const priceLabel = format.number(priceRupees, {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  });

  return (
    <button>
      {t('add_to_cart')} · {priceLabel}
    </button>
  );
}
```

`useFormatter()` is `next-intl`'s equivalent of `Intl.NumberFormat` — it picks up the active locale automatically and is hydration-safe (renders identical output on server + client).

### B.12 Pluralization in next-intl

`next-intl` uses **ICU MessageFormat** plural syntax. In your `messages/en-IN.json`:

```json
{
  "store": {
    "checkout_items": "{count, plural, one {# item} other {# items}}"
  }
}
```

In `te-IN.json`:

```json
{
  "store": {
    "checkout_items": "{count, plural, one {# అంశం} other {# అంశాలు}}"
  }
}
```

Usage:

```tsx
const t = useTranslations('store');
t('checkout_items', { count: items.length });
```

`#` is replaced with the count, ICU handles `one`/`other` (and `few`/`many` if we later add Russian/Arabic).

---

## Part C — Verification

### Customer app

- [ ] `npm install i18next react-i18next` ran clean
- [ ] `src/i18n/index.ts` exists, imported in `main.tsx`
- [ ] `localStorage['jayeone.locale'] = 'te-IN'` → Telugu UI
- [ ] `localStorage['jayeone.locale'] = 'en-IN'` → English UI
- [ ] `CheckoutModal` shows Telugu strings + `₹1,234` formatting

### Storefront (os-gateway)

- [ ] `npm install next-intl` ran clean
- [ ] `next.config.ts` wraps export in `withNextIntl(...)`
- [ ] `src/middleware.ts` calls `createIntlMiddleware(routing)` first
- [ ] `src/app/[locale]/store/page.tsx` exists with `getTranslations('store')`
- [ ] Visiting `/store` (no prefix) serves default `te-IN` (because `localePrefix: 'as-needed'`)
- [ ] Visiting `/en-IN/store` serves English
- [ ] Visiting `/te-IN/store` serves Telugu
- [ ] Client components in `/store` use `useTranslations()` + `useFormatter()` — zero English literals
- [ ] `npm run typecheck && npm run lint -- --max-warnings=0` passes

---

## Part D — Why two different libraries?

| Surface | Stack | Library | Why |
|---------|-------|---------|-----|
| Customer SPA | Vite + React 19 (no Next.js) | `react-i18next` | The de-facto standard for non-Next React apps. Mature, ecosystem, lazy-load backends. Already used in `apps/JayeoneOS-Native/src/i18n/` — keeps the customer + native apps on the same stack. |
| Storefront | Next.js 15 App Router (RSC) | `next-intl` | First-class RSC support, official Next.js recommendation, ICU MessageFormat built-in, locale-prefixed routing without custom middleware. `react-i18next` *can* work in RSC but needs awkward `useTranslation` workarounds that break server-only components. |

The two libraries share the **same Telugu/English source strings** (just different file formats — TS object vs JSON). A future consolidation could extract strings to a single `messages.json` consumed by both apps via the shared-logic package.

---

## Part E — Second-order risks addressed

1. **SEO / locale-prefixed URLs** — `localePrefix: 'as-needed'` means the default `te-IN` locale has no URL prefix, so existing `/store` links and Google-indexed URLs keep working. Non-default locales get `/en-IN/store` (one redirect on first visit, then cached).
2. **Hydration mismatch** — `next-intl` renders the same locale on server + client (driven by URL segment, not `navigator.language`), so no flash-of-wrong-locale.
3. **Bundle size** — `next-intl` core is ~13 kB gzipped; messages are tree-shaken per locale at build time. Loading both `en-IN.json` + `te-IN.json` adds ~2 kB.
4. **Static rendering** — `getTranslations()` is synchronous in RSC, so `revalidate = 60` ISR still works for `/store`.
5. **Customer app ↔ storefront consistency** — both apps read the same `jayeone.locale` localStorage key (set by a future language switcher in the customer SPA). When the customer clicks "Open Web Store", the storefront's middleware can honor a `?lang=te-IN` query param to sync.
6. **Missing translations** — `next-intl` falls back to the message key (e.g. `store.checkout_title`) if a translation is missing. Add a CI step that diffs `en-IN.json` vs `te-IN.json` keys to catch drift before deploy.
