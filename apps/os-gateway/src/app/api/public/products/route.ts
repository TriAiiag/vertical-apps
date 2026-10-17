import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { tokenizeSearchQuery, expandSearchTerms, getProduceTeluguName } from '@jayeone/shared-logic';

export const revalidate = 60; // Cache for 1 minute (Fallback TTL if webhook fails)

export async function GET(req: NextRequest) {
  try {
    const supabase = getSupabaseServerAdmin();
    const searchParams = req.nextUrl.searchParams;
    let rawQuery = (searchParams.get('q') || '').replace(/[\x00-\x1F\x7F]/g, '').trim();
    if (rawQuery.length > 200) {
      rawQuery = rawQuery.slice(0, 200);
    }
    const category = searchParams.get('category');
    const page = Math.max(0, Math.floor(Number(searchParams.get('page')) || 0));
    const PAGE_SIZE = 16;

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
      return emptyRes;
    }

    const searchTerms = rawQuery ? expandSearchTerms(rawQuery).slice(0, 12) : [];
    const isSearchMode = searchTerms.length > 0;
    let productsData: any[] = [];
    let rpcSucceeded = false;

    const cursorCreatedAt = searchParams.get('cursor_created_at') || null;
    const cursorId = searchParams.get('cursor_id') || null;

    // Keyset cursor validation (Finding F-2): require both cursor params or neither
    if ((cursorCreatedAt && !cursorId) || (!cursorCreatedAt && cursorId)) {
      return apiError('Both cursor_created_at and cursor_id must be provided together', 400);
    }

    if (cursorCreatedAt) {
      if (isNaN(Date.parse(cursorCreatedAt))) {
        return apiError('Invalid cursor_created_at timestamp format', 400);
      }
    }

    if (cursorId) {
      const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!UUID_REGEX.test(cursorId)) {
        return apiError('Invalid cursor_id UUID format', 400);
      }
    }

    // In Search Mode: Cursor pagination is mathematically incompatible with relevance ranking (ts_rank),
    // as proven by Chair Z r162 (66.7% row loss). In search mode, pagination is strictly offset-based.
    const effectiveCursorCreatedAt = isSearchMode ? null : cursorCreatedAt;
    const effectiveCursorId = isSearchMode ? null : cursorId;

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
        status: p.arbiter_status === 'SAFE'
          ? 'Verified Clean'
          : p.arbiter_status === 'MONITOR'
          ? 'Under Monitoring'
          : p.purity_score
          ? 'AI Assessed'
          : 'Awaiting Scan',
        verifyScore: p.purity_score ?? null,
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

    const response = apiSuccess({ 
      products, 
      hasMore: productsData.length === PAGE_SIZE, 
      page, 
      category,
      nextCursor 
    });
    response.headers.set('X-Jayeone-Search-Path', rpcSucceeded ? 'rpc' : 'fallback');
    return response;

  } catch (err) {
    console.error('[Public Products API] Unexpected Error:', err);
    return apiError('An unexpected error occurred.');
  }
}

