import { NextRequest } from 'next/server';
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { verifyAdminSession } from "@/lib/security/route-guards";
import { genAI } from "@/lib/ai/ai-clients";
import { verifyCSRF } from "@/lib/security/csrf";
import { apiSuccess, apiError } from '@/lib/api-utils';

/**
 * JAYEONE OS: KNOWLEDGE EMBEDDER
 * Takes an AI result → converts to 768-D vector → stores in Supabase.
 * This is the magic that makes the "Google Search" possible.
 */

export async function POST(req: NextRequest) {
  try {
    // 🔐 ADMIN AUTH GUARD
    const sessionCookie = req.cookies.get("jayeone_admin_session")?.value;
    if (!await verifyAdminSession(sessionCookie)) {
        return apiError("Unauthorized. Admin session required.", 401);
    }

    // 🛡️ CSRF HARDENING: Verify double-submit token
    const isCSRFValid = await verifyCSRF(req);
    if (!isCSRFValid) {
        return apiError("CSRF verification failed.", 403);
    }

    const { vaultId, text } = await req.json();

    if (!vaultId || !text) {
      return apiError("Missing vaultId or text", 400);
    }

    // 1. Generate Embedding via Gemini
    // text-embedding-004 is current state-of-the-art for Gemini
    const model = genAI.getGenerativeModel({ model: "gemini-embedding-001" });
    const result = await model.embedContent(text);
    const embedding = result.embedding.values;

    // 2. Update the vault record with the vector
    const supabase = getSupabaseServerAdmin();
    const { error } = await supabase
      .from("intelligence_vault")
      .update({ embedding: embedding })
      .eq("id", vaultId);

    if (error) throw error;

    return apiSuccess({ 
      vaultId, 
      dimensions: embedding.length 
    });

  } catch (error: any) {
    console.error('[KB-Embed] Error:', error);
    return apiError(error.message);
  }
}
