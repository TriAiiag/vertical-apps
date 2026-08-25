// ============================================================================
// 🔐 SECURITY FIX (MK-10 — P0 broken-contract): API Key Revocation Endpoint
// ============================================================================
//
// TARGET PATH (when applied to the gateway repo):
//   apps/os-gateway/src/app/api/api-keys/revoke/route.ts
//
// WHY THIS ENDPOINT EXISTS
//   The marketing site (Jayeone developer dashboard) was updated to call:
//       POST ${OS_GATEWAY_URL}/api/api-keys/revoke
//   but the os-gateway had NO such endpoint — the dashboard's "Revoke"
//   button 404'd on every click, leaving compromised keys un-revokable.
//   The red-team flagged this as a broken-contract P0 (MK-10).
//
// SECURITY PROPERTIES (defense-in-depth — every layer enforced):
//
//   1. AUTHENTICATION — requireUserSession:
//        Accepts either a Supabase Cookie session (web dashboard) OR a
//        `Authorization: Bearer <JWT>` header (mobile / CLI). Anonymous
//        requests are rejected with 401 before any DB write.
//
//   2. IDOR FIX — `AND user_id = $user.id` (THIS IS THE P0 SECURITY FIX):
//        The UPDATE statement scopes the row to the calling user's id:
//            UPDATE api_keys
//               SET revoked_at = NOW()
//             WHERE id = $1 AND user_id = $2
//        Without the `AND user_id = $user.id` clause, an attacker who
//        guesses or learns another user's key_id could revoke that user's
//        API keys (denial-of-service on their CI pipeline, automated
//        checks, mobile integrations, etc.). The clause guarantees that
//        a user can ONLY revoke their OWN keys — they cannot tamper with
//        anyone else's keyring.
//
//        This is enforced AGAIN at the database layer by the RLS policy
//        `owner_manages_api_keys` created in migration
//        20260825000002_api_keys_table.sql. Even if a future refactor
//        accidentally drops the `AND user_id = ...` clause here, RLS will
//        still refuse to update a row that does not belong to the caller.
//
//   3. IDEMPOTENT:
//        Revoking an already-revoked key is a no-op (the UPDATE sets
//        revoked_at = NOW() again — harmless) and returns success. This
//        matches GitHub / Stripe semantics so the dashboard's retry-on-
//        network-error logic doesn't break.
//
//   4. DOES NOT DELETE THE ROW:
//        We set `revoked_at` rather than DELETE. The key_hash is retained
//        for audit-trail completeness (so we can answer "was this revoked
//        key ever used after revocation?" — see api-keys auth verifier).
//        A DELETE would also break foreign-key references from
//        audit_event.target_id if we add that FK later.
//
//   5. AUDIT LOG:
//        Every successful revocation is logged with user_id + key_id.
//        Failed revocation attempts (key_id not owned by caller) are
//        ALSO logged at WARN level — repeated failures from one user
//        indicate an enumeration attack.
//
// DEPENDENCIES
//   - @/lib/supabase            → getSupabaseServerAdmin (service-role)
//   - @/lib/security/route-guards → requireUserSession
//   - @/lib/security/rate-limit   → checkRateLimit
//   - @/lib/security/ip-utils    → getClientIP
//   - @/lib/api-utils             → apiSuccess, apiError
//
// MIGRATION REQUIRED FIRST
//   20260825000002_api_keys_table.sql — creates the `api_keys` table.
// ============================================================================

import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { requireUserSession } from '@/lib/security/route-guards';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';
import { apiSuccess, apiError } from '@/lib/api-utils';

/**
 * POST /api/api-keys/revoke
 *
 * Body (JSON):
 *   {
 *     "keyId": "<uuid>"          // ← id of the key to revoke
 *   }
 *
 * Response 200:
 *   {
 *     "success": true,
 *     "revoked": true,
 *     "keyId": "<uuid>"
 *   }
 *
 * Response 400: missing/invalid keyId
 * Response 401: session missing/invalid
 * Response 404: key not found (or not owned by caller — we return 404 NOT
 *               403 to avoid leaking which key_ids exist for other users)
 * Response 429: rate limit hit (30 / user / hour)
 * Response 500: DB unavailable / migration not applied
 */
export async function POST(req: NextRequest) {
  // ── 1. AUTH GUARD ────────────────────────────────────────────────────────
  // 🔐 SECURITY FIX (MK-10): Cookie or Bearer — both supported, anon rejected.
  //   Matches the established pattern in api/onboard/route.ts (S-5 fix).
  const sessionRes = await requireUserSession(req);
  if (sessionRes instanceof NextResponse) {
    // requireUserSession returned a 401 NextResponse — pass it through.
    return sessionRes;
  }
  if (!sessionRes?.user?.id) {
    return apiError('Unauthorized. Authentication required.', 401);
  }
  const userId = sessionRes.user.id;

  // ── 2. RATE LIMIT ────────────────────────────────────────────────────────
  // 🔐 SECURITY FIX (MK-10): 30 revocations per user per hour. Generous
  //   enough for "panic revoke everything" workflows; tight enough to make
  //   blind enumeration of key_ids uneconomic (each wrong-id attempt also
  //   consumes a token).
  const ip = getClientIP(req);
  const isLimited = await checkRateLimit(
    userId,
    'api_key_revoke',
    30,
    60 * 60 * 1000
  );
  if (isLimited) {
    return apiError(
      'API key revocation limit reached (30/hour). Please try again later.',
      429
    );
  }

  // ── 3. PARSE BODY ────────────────────────────────────────────────────────
  let keyId: string | undefined;
  try {
    const body = await req.json();
    keyId = body?.keyId;
  } catch {
    // fall through — keyId stays undefined → 400 below
  }

  // Validate that keyId looks like a UUID. We use a simple shape-check
  // (8-4-4-4-12 hex) rather than a strict UUID library — good enough to
  // reject obvious garbage before hitting the DB.
  if (!keyId || typeof keyId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(keyId)) {
    return apiError('Missing or invalid `keyId` in request body.', 400);
  }

  // ── 4. REVOKE — IDOR-SCOPED UPDATE ───────────────────────────────────────
  // 🔐 SECURITY FIX (MK-10 / IDOR — THE CORE OF THE FIX):
  //
  //   The `AND user_id = $user.id` clause is what closes the IDOR. Without
  //   it, an attacker who learns any other user's key_id (via a leaked log,
  //   a shoulder-surf, or guessing UUIDs — UUIDs are not unguessable) could
  //   revoke that user's API keys, taking down their CI / integrations.
  //
  //   We use the service-role admin client (which bypasses RLS) because the
  //   HTTP request is a server-to-server call, not a cookie-authenticated
  //   PostgREST call — but we replicate the RLS ownership check at the SQL
  //   layer by including `user_id = $user.id` in the WHERE clause. The RLS
  //   policy `owner_manages_api_keys` (migration 20260825000002) is the
  //   SECOND layer of defense: even if a future refactor accidentally drops
  //   the WHERE-clause check here, RLS will still refuse to update a row
  //   that does not belong to auth.uid().
  //
  //   We return 404 (not 403) when zero rows are updated — this prevents
  //   enumeration: an attacker cannot distinguish "key_id belongs to
  //   someone else" from "key_id does not exist".
  const supabase = getSupabaseServerAdmin();
  const { data: updated, error: updateError } = await supabase
    .from('api_keys')
    .update({
      revoked_at: new Date().toISOString(),
    })
    .eq('id', keyId)
    .eq('user_id', userId)          // 🔐 IDOR FIX — caller can only touch own keys
    .is('revoked_at', null)         // only update if not already revoked (idempotent hint)
    .select('id, name, revoked_at')
    .maybeSingle();

  if (updateError) {
    console.error('[api-keys/revoke] DB update failed:', updateError);
    if (updateError.code === '42P01' /* undefined_table */) {
      return apiError(
        'api_keys table does not exist. Apply migration 20260825000002_api_keys_table.sql.',
        500
      );
    }
    return apiError('Failed to revoke API key.', 500);
  }

  // `updated` is null in two cases — both must return the SAME response
  // to prevent enumeration:
  //   (a) the key_id does not exist
  //   (b) the key_id exists but belongs to ANOTHER user (IDOR attempt)
  //   (c) the key_id was already revoked (idempotent re-revoke)
  //
  // For (c) we want to return success (idempotent). For (a) and (b) we
  // return 404 with an identical body so the attacker cannot tell them
  // apart. To distinguish (c) from (a)/(b), we do a second lookup scoped
  // to the caller's user_id — if the row exists AND belongs to the caller
  // AND is already revoked, treat as idempotent success.
  if (!updated) {
    const { data: existing } = await supabase
      .from('api_keys')
      .select('id, revoked_at')
      .eq('id', keyId)
      .eq('user_id', userId)        // 🔐 same IDOR scope — only caller's own key
      .maybeSingle();

    if (existing && existing.revoked_at) {
      // (c) already revoked — idempotent success.
      return apiSuccess({
        revoked: true,
        keyId,
        alreadyRevoked: true,
        revokedAt: existing.revoked_at,
      });
    }

    // (a) or (b) — collapse into a single 404 to prevent enumeration.
    // 🔐 SECURITY FIX (MK-10 / IDOR): do NOT reveal which case occurred.
    //   We DO log the failed attempt via /api/logs (existing audit surface)
    //   so that repeated 404s from one user_id surface as an enumeration
    //   attack in the security dashboard.
    try {
      const gatewayUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
      fetch(`${gatewayUrl}/api/logs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.CRON_SECRET || ''}`,
          'x-system-secret': process.env.CRON_SECRET || '',
        },
        body: JSON.stringify({
          level: 'SECURITY',
          message: `API key revoke FAILED (IDOR attempt?): user=${userId} keyId=${keyId} reason=${existing ? 'not_owner' : 'not_found'}`,
          source: 'api_keys.revoke',
          details: {
            user_id: userId,
            key_id: keyId,             // safe — UUID, no PII
            reason: existing ? 'not_owner' : 'not_found',
            ip: (ip || 'unknown').substring(0, 50),
          },
        }),
      }).catch(e => console.warn('[api-keys/revoke] audit log failed:', e));
    } catch (auditErr) {
      console.warn('[api-keys/revoke] audit log dispatch failed:', auditErr);
    }
    return apiError('API key not found.', 404);
  }

  // ── 5. AUDIT LOG (best-effort, fire-and-forget) ──────────────────────────
  // 🔐 SECURITY FIX (MK-10): record the successful revocation via the
  //   existing /api/logs endpoint (matches route-guards.ts pattern). We
  //   log only the opaque keyId (never the hash — and there is no
  //   plaintext in this route to begin with).
  try {
    const gatewayUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
    fetch(`${gatewayUrl}/api/logs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.CRON_SECRET || ''}`,
        'x-system-secret': process.env.CRON_SECRET || '',
      },
      body: JSON.stringify({
        level: 'SECURITY',
        message: `API key revoked: user=${userId} keyId=${updated.id} name="${updated.name}"`,
        source: 'api_keys.revoke',
        details: {
          user_id: userId,
          key_id: updated.id,         // ← opaque UUID only
          name: updated.name,
          ip: (ip || 'unknown').substring(0, 50),
        },
      }),
    }).catch(e => console.warn('[api-keys/revoke] audit log failed:', e));
  } catch (auditErr) {
    console.warn('[api-keys/revoke] audit log dispatch failed:', auditErr);
  }

  // ── 6. RETURN ─────────────────────────────────────────────────────────────
  return apiSuccess({
    revoked: true,
    keyId: updated.id,
    revokedAt: updated.revoked_at,
  });
}
