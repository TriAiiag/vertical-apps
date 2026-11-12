import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { tokenizeSearchQuery, expandSearchTerms, getProduceTeluguName } from '@jayeone/shared-logic';
import { checkRateLimitDetailed } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';

/**
 * W1 r164-D4 (F-A6): the previous route-segment revalidate export (60s) was
 * a phantom control — a handler that reads `req.nextUrl.searchParams` is
 * classified ƒ Dynamic by Next 15, so no Cache-Control was ever emitted
 * and the revalidatePath webhook was a no-op for this route. The honest
 * absorption layer is now twofold:
 *   1. Explicit Cache-Control on success responses (s-maxage honored by
 *      Vercel's edge / any CDN in front of the deployment).
 *   2. Upstash sliding-window rate limit (60 req/min/IP) via the repo's
 *      battle-tested checkRateLimit primitive (denial-only L1 cache).
 */
export const dynamic = 'force-dynamic';

const PAGE_SIZE = 16;
/** W1 r164-D3: page ceiling — 422 beyond 500 (8000 offset rows). */
const MAX_PAGE = 500;

export async function GET(req: NextRequest) {
  try {
    // ─── W1 r164-D4: rate limit (60 req/min/IP) ────────────────────────────
    // Seat B r165 review (F1): use the repo's own hardened resolution utility
    // (req.ip on Vercel → cf-connecting-ip → x-real-ip; never a blindly
    // parsed x-forwarded-for) — the same identity source as 40+ other routes.
    const clientIp = getClientIP(req);
    const rl = await checkRateLimitDetailed(clientIp, 'public-products', 60, 60_000);
    if (rl.rateLimited) {
      const retryAfterSec = Math.max(1, Math.ceil((rl.retryAfterMs ?? 60_000) / 1000));
      const res = apiError('Too many requests. Please retry shortly.', 429);
      res.headers.set('Retry-After', String(retryAfterSec));
      res.headers.set('Cache-Control', 'no-store');
      return res;
    }

    const supabase = getSupabaseServerAdmin();
    const searchParams = req.nextUrl.searchParams;
    let rawQuery = (searchParams.get('q') || '').replace(/[\x00-\x1F\x7F]/g, '').trim();
    if (rawQuery.length > 200) {
      rawQuery = rawQuery.slice(0, 200);
    }
    const category = searchParams.get('category');
    // W1 r164-D3: hard page ceiling. `page=1e9` previously produced
    // OFFSET 1.6e10 against PostgREST — bounded only by catalog cardinality.
    const rawPage = Math.floor(Number(searchParams.get('page')) || 0);
    if (rawPage > MAX_PAGE) {
      const res = apiError(`page exceeds maximum of ${MAX_PAGE}`, 422);
      res.headers.set('Cache-Control', 'no-store');
      return res;
    }
    const page = Math.max(0, rawPage);

    const VALID_CATEGORIES = new Set([
      "Vegetables", "Fruits", "Groceries", "Masala & Spices",
      "Pickles & Preserves", "Jaggery & Sweets", "Oils & Soaps",
      "Dried & Powdered", "Snacks"
    ]);

    // Level 3 Tokenization & Positive Allowlist
    const tokens = rawQuery ? tokenizeSearchQuery(rawQuery) : [];

    // If query provided but no valid alphanumeric or Telugu token exists, reject safely
    if (rawQuery.length > 0 && tokens.length === 0) {
      const emptyRes = apiSuccess({ products: [], page, pageSize: PAGE_SIZE, total: 0 });
      emptyRes.headers.set('X-Jayeone-Search-Path', 'none');
      // Seat C r165 review (NIT-9): this early return previously skipped the
      // explicit cache policy — give it the same no-store treatment as other
      // non-standard paths so no shared cache ever pins an empty result.
      emptyRes.headers.set('Cache-Control', 'no-store');
      return emptyRes;
    }

    const searchTerms = rawQuery ? expandSearchTerms(rawQuery).slice(0, 24) : [];
    const isSearchMode = searchTerms.length > 0;
    let productsData: any[] = [];
    let rpcSucceeded = false;

    const cursorCreatedAt = searchParams.get('cursor_created_at') || null;
    const cursorId = searchParams.get('cursor_id') || null;

    // Keyset cursor validation (Finding F-2): require both cursor params or neither
    if ((cursorCreatedAt && !cursorId) || (!cursorCreatedAt && cursorId)) {
      return apiError('Both cursor_created_at and cursor_id must be provided together', 400);
    }

    // W1 r164-D2 (F-C3) + r168-E5 (F-167-1): validate via `new Date(x)`,
    // then bind a MICROSECOND-faithful canonical UTC form.
    // Date.parse alone accepts what PostgreSQL rejects (e.g. `2026-02-30`
    // rolls to Mar 2 in V8 but is a 22007 cast error in PG) — the raw value
    // then killed the RPC and silently downgraded pagination to the
    // cursor-blind fallback. Binding a canonical UTC ISO form means the
    // RPC always receives a PG-valid TIMESTAMPTZ, kills the `+05:30`-
    // encoding 400 class, and never echoes unnormalized input into logs.
    // F-167-1 (r167 Seat A, live-proven): `toISOString()` alone FLOORS to
    // milliseconds (V8 Date is ms-resolution), so a µs-precision anchor
    // from PostgREST (`.123456+00:00`) lost its last three digits at the
    // bind — rows inside the anchor's final millisecond with µs above the
    // floor failed the keyset predicate `(created_at, id) < (floored_ts,
    // id)` and were silently never delivered (4/41 row loss on a
    // same-instant cluster; transaction-stable DEFAULT now() makes bulk
    // inserts hit this systematically). Fix: carry the RAW input's
    // fractional-second digits (padded/truncated to 6 = PG timestamptz
    // resolution) into the UTC form. Zone offsets are minute-aligned, so
    // the fraction is invariant under the zone shift Date applies.
    let effectiveCursorCreatedAt: string | null = null;
    if (cursorCreatedAt) {
      const d = new Date(cursorCreatedAt);
      if (isNaN(d.getTime())) {
        return apiError('Invalid cursor_created_at timestamp format', 400);
      }
      // r168-E5: sub-second digits come from the RAW param — the Date
      // object has already floored them to ms. Anchored to an HH:MM:SS
      // time part so a stray '.'/',' earlier in a non-ISO string can
      // never be misread as the fraction.
      const CURSOR_TS_FRACTION = /[Tt ][0-9]{2}:[0-9]{2}:[0-9]{2}[.,]([0-9]{1,9})/;
      const frac = CURSOR_TS_FRACTION.exec(cursorCreatedAt);
      const micros = frac ? frac[1].slice(0, 6).padEnd(6, '0') : '000000';
      effectiveCursorCreatedAt = d.toISOString().replace(
        /\.([0-9]{3})Z$/,
        `.${micros}Z`
      );
    }

    let effectiveCursorId: string | null = null;
    if (cursorId) {
      // W1 r168-E1 (r166/r167 P0): group 3 restored to {4}. The r165 D2
      // edit dropped a nibble ({3}), so the pattern admitted only 35-char
      // 8-4-3-4-12 shapes that PostgreSQL never emits and rejected every
      // real gen_random_uuid() cursor — browse Load More was 100% broken
      // (400 loop that replaced the rendered grid). Version nibble stays
      // widened to [0-9a-f] (UUIDv7-ready, r164 advisory C-5). Behavioral
      // guards: .agents/evals/w1_uuid_cursor_battery.py (RFC-4122
      // fixtures, J2) + src/__tests__/w1/products-cursor-route.test.ts.
      const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!UUID_REGEX.test(cursorId)) {
        return apiError('Invalid cursor_id UUID format', 400);
      }
      effectiveCursorId = cursorId;
    }

    // In Search Mode: Cursor pagination is mathematically incompatible with relevance ranking (ts_rank),
    // as proven by Chair Z r162 (66.7% row loss). In search mode, pagination is strictly offset-based.
    if (isSearchMode) {
      effectiveCursorCreatedAt = null;
      effectiveCursorId = null;
    }

    // ─── Level 4: Parameterized Database RPC (search_products_v2) ───────────
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('search_products_v2', {
        p_terms: searchTerms.length > 0 ? searchTerms : null,
        p_category: (category && category !== 'All' && VALID_CATEGORIES.has(category)) ? category : null,
        p_limit: PAGE_SIZE,
        p_offset: page * PAGE_SIZE,
        p_cursor_created_at: effectiveCursorCreatedAt,
        p_cursor_id: effectiveCursorId,
      });

      if (rpcError) {
        console.error('[Public Products API] search_products_v2 RPC failed, falling back:', rpcError);
      } else if (rpcData) {
        productsData = rpcData;
        rpcSucceeded = true;
      }
    } catch (err) {
      console.error('[Public Products API] search_products_v2 exception, falling back:', err);
    }

    // ─── Level 3 Fallback: Tokenized Positive Allowlist ─────────────────────
    if (!rpcSucceeded) {
      // W1 r180 (r179 Shadow B, P3): the fallback is cursor-blind (offset-only
      // over a re-filtered base). Serving it with a cursor present silently
      // truncated the catalog — Load More's fresh-check found 0 new rows,
      // setHasMore(false), no error surfaced, and deeper rows became
      // unreachable by ANY client action while the RPC was down. Fail
      // closed instead: a 503 keeps the client's fetchError → "Try Again"
      // affordance alive and honest.
      if (effectiveCursorCreatedAt || effectiveCursorId) {
        const unavailable = apiError('Search backend temporarily unavailable — pagination paused, please retry.', 503);
        unavailable.headers.set('Cache-Control', 'no-store');
        unavailable.headers.set('Retry-After', '5');
        return unavailable;
      }
      let dbQuery = supabase
        .from('products')
        .select(`
          id, name, name_telugu, price_per_unit, unit, image, purity_score, last_scan_at, 
          arbiter_status, category, acoustic_note, last_decision_id, available_quantity,
          created_at,
          farmers(id, name),
          arbiter_decisions!last_decision_id(metadata)
        `)
        .eq('is_active', true);

      if (searchTerms.length > 0) {
        const orConditions = searchTerms
          .map(t => `name.ilike.%${t}%,name_telugu.ilike.%${t}%`)
          .join(',');
        dbQuery = dbQuery.or(orConditions);
      }

      if (category && category !== 'All' && VALID_CATEGORIES.has(category)) {
        dbQuery = dbQuery.ilike('category', category);
      }

      // Finding F-2 / Directive B-7: Deterministic tiebreaker on (created_at DESC, id DESC)
      const { data, error } = await dbQuery
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

      if (error) {
        console.error('[Public Products API] DB Error:', error);
        return apiError('Unable to fetch products.');
      }
      productsData = data || [];
    }
    
    const products = productsData.map((p: any) => {
      const decision = p.arbiter_decisions || (p.metadata ? { metadata: p.metadata } : null);
      const teluguName = p.name_telugu || getProduceTeluguName(p.name);
      return {
        id: p.id,
        name: p.name,
        name_telugu: teluguName,
        nameTelugu: teluguName,
        source: p.farmer_name || (p.farmers as any)?.name || 'Jayeone Farmer',
        // Phase 0a: INTEGER PAISE number (products.price_per_unit contract).
        // The old `₹${...}` string broke the Vite client's Number() parse
        // (₹NaN, audit T1-7); clients now divide by 100 for display.
        price: Math.round(Number(p.price_per_unit)),
        price_paise: Math.round(Number(p.price_per_unit)),
        unit: p.unit || 'kg',
        arbiter_status: p.arbiter_status ?? null,
        category: p.category ?? null,
        // R346 Batch A (T4 trust pass, R345 A1/K7): the status string must
        // describe the AI scan — never imply laboratory/chemical/food-safety
        // certification. "Verified Clean" is retired.
        status: p.arbiter_status === 'SAFE'
          ? 'AI Scan: Clear'
          : p.arbiter_status === 'MONITOR'
          ? 'AI Scan: Monitor'
          : p.purity_score
          ? 'AI Assessed'
          : 'Awaiting Scan',
        // R346 A: purity_score stores Math.round(arbiter classifier
        // confidence) — exposed under its accurate name. `verifyScore` is
        // REMOVED (public contract change, documented in the R346 receipt;
        // all in-repo consumers updated in this commit). Nulls stay null.
        aiConfidence: p.purity_score ?? null,
        lastScanAt: p.last_scan_at,
        acousticNote: p.acoustic_note,
        lastDecisionId: p.last_decision_id,
        isOutOfStock: Number(p.available_quantity ?? 0) <= 0,
        // 🔒 FEATURE #7 FIX: Replace raw GPS with boolean trust signal.
        // Previously: location: { lat: decision.location_lat, lng: decision.location_lng }
        // This leaked exact farm coordinates to any customer — DPDP Act 2023 violation.
        // Now: boolean "locationVerified" — customers see "Location verified ✓" not coordinates.
        locationVerified: !!p.last_decision_id,
        ndmi: decision?.metadata?.ndmi ?? null,
        nitrogenStatus: decision?.metadata?.nitrogen_status ?? null,
        imageAlt: p.name,
        // Truth Pass: image stays null when the farmer has none — no shared
        // stock-photo fallback for the whole catalog.
        image: p.image || null,
        created_at: p.created_at,
        rankScore: p.rank_score ?? null
      };
    });
    
    const lastRow = productsData.length > 0 ? productsData[productsData.length - 1] : null;
    const nextCursor = (!isSearchMode && productsData.length === PAGE_SIZE && lastRow && lastRow.created_at) ? {
      cursor_created_at: lastRow.created_at,
      cursor_id: lastRow.id
    } : null;

    // W1 advisory (r164 §7): wire search_analytics NOW — Stage-3 ranking
    // cannot retrofit history it never logged. Fire-and-forget insert via
    // the service-role client (bypasses RLS); a failure here must never
    // fail or delay the customer's search response. First result page only
    // (page 0 / no cursor) so redelivery-style repeat fetches don't
    // double-count the same query.
    if (isSearchMode && page === 0) {
      // Seat B r165 review (F2): store a SANITIZED query form — strip
      // markup delimiters, quotes, and bidi/zero-width characters so the
      // analytics rows are inert for any future admin dashboard (the
      // control-char strip above happens pre-tokenizer and is not enough).
      const sanitizedQuery = rawQuery
        .replace(/[<>"'`]/g, '')
        .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
        .slice(0, 200);
      // Promise.resolve(...) absorbs both a real thenable and a plain object
      // (defensive for unit-test mocks that return non-promise builders).
      void Promise.resolve(
        supabase.from('search_analytics').insert({
          query_text: sanitizedQuery || null,
          mode: 'search',
          category: category ?? null,
          result_count: productsData.length,
          search_path: rpcSucceeded ? 'rpc' : 'fallback',
        })
      ).then(() => undefined, (e: unknown) => {
        console.warn('[Public Products API] search_analytics insert failed (non-fatal):',
          e instanceof Error ? e.message : e);
      });
    }

    const response = apiSuccess({ 
      products, 
      hasMore: productsData.length === PAGE_SIZE, 
      page, 
      category,
      nextCursor 
    });
    response.headers.set('X-Jayeone-Search-Path', rpcSucceeded ? 'rpc' : 'fallback');
    // W1 r164-D4: real, verified caching semantics replacing the phantom
    // revalidate=60. Browse pages are stable listing pages — 60s CDN TTL
    // with 120s stale-while-revalidate absorbs repeat traffic; search pages
    // key on the full URL (query included) and get a shorter 30s TTL.
    response.headers.set('Cache-Control', isSearchMode
      ? 'public, s-maxage=30, stale-while-revalidate=60'
      : 'public, s-maxage=60, stale-while-revalidate=120');
    return response;

  } catch (err) {
    console.error('[Public Products API] Unexpected Error:', err);
    return apiError('An unexpected error occurred.');
  }
}

