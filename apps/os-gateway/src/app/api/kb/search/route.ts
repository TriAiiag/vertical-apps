import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { embed } from '@/lib/ai/embeddings';
import { requireAdminSession } from '@/lib/security/route-guards';

/**
 * JAYEONE OS: SEMANTIC SEARCH (RAG)
 * The "Google-like" search over our own knowledge.
 * Finds similar past questions and returns their answers instantly.
 *
 * 🔧 FEATURE #6 FIX: Use adaptive embeddingManager instead of hardcoded
 * gemini-embedding-001 (3072-D). The DB may be on text-embedding-004
 * (768-D) — hardcoding causes dimension mismatch errors.
 */

import { getClientIP } from "@/lib/security/ip-utils";

export async function POST(req: NextRequest) {
  try {
    // W1 r180 (r179 Shadow D M5): this route spends Gemini embeddings and
    // exercises the service-role match_knowledge RPC on arbitrary input —
    // previously reachable by ANY client presenting a cookie merely NAMED
    // jayeone_admin_session (edge gate is name-presence-only). Zero shipped
    // UI callers (repo-wide census r180), so a real admin-session gate
    // breaks nothing today; re-open deliberately (with an auth design) if
    // the KB widget ships.
    const unauthorized = await requireAdminSession(req);
    if (unauthorized) return unauthorized;

    const ip = getClientIP(req);
    const isLimited = await checkRateLimit(ip, 'kb_search', 15, 60 * 1000);
    if (isLimited) {
        return apiError('Rate limit exceeded.', 429);
    }

    const supabase = getSupabaseServerAdmin();
    const { query, domain, matchThreshold = 0.80, matchCount = 3 } = await req.json();

    if (!query) {
      return apiError("Missing query text", 400);
    }

    // 🔧 FEATURE #6 FIX: Use adaptive embed() instead of hardcoded model.
    // This automatically uses the correct embedding model (text-embedding-004,
    // 768-D) that matches the database schema. Previously hardcoded to
    // gemini-embedding-001 (3072-D) which caused dimension mismatch errors.
    const embedResult = await embed(query);
    const queryVector = embedResult.vector;

    // 2. Call the Postgres RPC function for vector similarity search
    const { data: matches, error } = await (supabase as any).rpc('match_knowledge', {
      query_embedding: queryVector,
      match_threshold: matchThreshold,
      match_count: matchCount,
      filter_domain: domain || null
    });

    if (error) throw error;

    return apiSuccess({
      query,
      results: matches || [],
      cache_hit: (matches && matches.length > 0 && matches[0].similarity > 0.85)
    });

  } catch (error: any) {
    console.error('[KB-Search] Error:', error);
    return apiError(error.message);
  }
}
