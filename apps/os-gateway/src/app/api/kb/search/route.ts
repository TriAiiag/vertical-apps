import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { genAI } from "@/lib/ai/ai-clients";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { apiSuccess, apiError } from '@/lib/api-utils';

/**
 * JAYEONE OS: SEMANTIC SEARCH (RAG)
 * The "Google-like" search over our own knowledge.
 * Finds similar past questions and returns their answers instantly.
 */

import { getClientIP } from "@/lib/security/ip-utils";

export async function POST(req: NextRequest) {
  try {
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

    // 1. Convert user query to vector
    const model = genAI.getGenerativeModel({ model: "gemini-embedding-001" });
    const embedResult = await model.embedContent(query);
    const queryVector = embedResult.embedding.values;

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
