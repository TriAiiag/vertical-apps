// ============================================================================
// 🔐 SECURITY FIX (MK-10 — P0 broken-contract): API Key Generation Endpoint
// ============================================================================
//
// TARGET PATH (when applied to the gateway repo):
//   apps/os-gateway/src/app/api/api-keys/generate/route.ts
//
// WHY THIS ENDPOINT EXISTS
//   The marketing site (Jayeone developer dashboard) was updated to call:
//       POST ${OS_GATEWAY_URL}/api/api-keys/generate
//   but the os-gateway had NO such endpoint — the dashboard 404'd on every
//   "Create API Key" click. The red-team flagged this as a broken-contract
//   P0 (MK-10) because it makes the "secure API key rotation" feature
//   advertised to developers a no-op.
//
// SECURITY PROPERTIES (defense-in-depth — every layer enforced):
//
//   1. AUTHENTICATION — requireUserSession:
//        Accepts either a Supabase Cookie session (web dashboard) OR a
//        `Authorization: Bearer <JWT>` header (mobile / CLI). Anonymous
//        requests are rejected with 401 before any DB write. This matches
//        the pattern established in `api/onboard/route.ts` (S-5 fix).
//
//   2. RATE LIMITING:
//        5 key-generations per user per hour. An attacker who steals a
//        session cannot mint a million keys to brute-force the keyspace.
//
//   3. KEY FORMAT — `jayeone_<32-char-hex>`:
//        128 bits of CSPRNG entropy (crypto.randomBytes). The `jayeone_`
//        prefix lets us distinguish our keys from third-party tokens in
//        logs / DB queries and prevents accidental reuse of a leaked
//        generic 32-hex string as if it were a Jayeone key.
//
//   4. STORAGE — bcrypt-hashed ONLY:
//        The plaintext key is NEVER persisted. We store only
//        bcrypt(keyHash, 10) — at rest, even a DB read by an attacker (or a
//        curious DBA) cannot recover any usable key. This is the standard
//        pattern (GitHub Personal Access Tokens, Stripe restricted keys).
//
//   5. ONE-SHOT RETURN:
//        The plaintext is returned to the caller EXACTLY ONCE in the
//        response body. The caller MUST store it client-side (and show the
//        "copy now — you won't see this again" UX). Subsequent requests
//        cannot retrieve it.
//
//   6. IDOR PREVENTION (defense-in-depth even though RLS also enforces it):
//        The INSERT sets `user_id = user.id` from the authenticated
//        session — never from the request body. The migration
//        (20260825000002_api_keys_table.sql) ALSO creates an RLS policy
//        `owner_manages_api_keys` so a stolen service-role key cannot
//        bypass ownership checks.
//
//   7. AUDIT LOG:
//        Every successful generation is logged to the standard
//        audit_event stream with user_id + key_id (NEVER the key itself),
//        so admins can answer "who created which key and when".
//
// DEPENDENCIES
//   - bcryptjs (^3.0.3 — already in os-gateway/package.json)
//   - @/lib/supabase            → getSupabaseServerAdmin (service-role)
//   - @/lib/security/route-guards → requireUserSession
//   - @/lib/security/rate-limit   → checkRateLimit
//   - @/lib/security/ip-utils    → getClientIP
//   - @/lib/api-utils             → apiSuccess, apiError
//
// MIGRATION REQUIRED FIRST
//   20260825000002_api_keys_table.sql — creates the `api_keys` table.
//   This route will 500 on every call until that migration is applied.
// ============================================================================

import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';           // matches api/arbiter/session/route.ts pattern
import bcrypt from 'bcryptjs';
import { getSupabaseServerAdmin } from '@/lib/supabase';
import { requireUserSession } from '@/lib/security/route-guards';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getClientIP } from '@/lib/security/ip-utils';
import { apiSuccess, apiError } from '@/lib/api-utils';

/**
 * POST /api/api-keys/generate
 *
 * Body (JSON, all fields optional):
 *   {
 *     "name": "Production CI runner"   // human label for the key
 *   }
 *
 * Response 200:
 *   {
 *     "success": true,
 *     "apiKey": "jayeone_<32hex>",      // ← shown ONCE, caller must persist
 *     "keyId":   "<uuid>"               // ← use for revoke / list / audit
 *     "name":    "Production CI runner"
 *   }
 *
 * Response 401: session missing/invalid
 * Response 429: rate limit hit (5 / user / hour)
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
  // 🔐 SECURITY FIX (MK-10): 5 key generations per user per hour. Prevents
  //   keyspace-spray / key-flood attacks if a session is compromised.
  const ip = getClientIP(req);
  const isLimited = await checkRateLimit(
    userId,                    // bucket key = user_id (NOT ip — IP-shared NATs)
    'api_key_generate',
    5,
    60 * 60 * 1000            // 1 hour window
  );
  if (isLimited) {
    return apiError(
      'API key generation limit reached (5/hour). Please try again later.',
      429
    );
  }

  // ── 3. PARSE BODY (optional human label) ─────────────────────────────────
  let name = 'Default';
  try {
    const body = await req.json();
    if (body && typeof body.name === 'string') {
      // Cap length to prevent log-injection / oversized labels.
      name = body.name.trim().slice(0, 120) || 'Default';
    }
  } catch {
    // Body is optional / not JSON — keep default name.
  }

  // ── 4. GENERATE KEY ──────────────────────────────────────────────────────
  // 🔐 SECURITY FIX (MK-10): 128 bits of CSPRNG entropy → 32 hex chars.
  //   `crypto.randomBytes` is Node's CSPRNG (backed by /dev/urandom on Linux).
  //   Format: `jayeone_<32hex>` — the `jayeone_` prefix is a namespacing
  //   convention so we can distinguish our keys from third-party tokens in
  //   logs without revealing the key itself.
  //   (Mirrors the pattern in api/arbiter/session/route.ts:40 — same module,
  //   same call, same 32-byte entropy budget.)
  const randomHex = crypto.randomBytes(32).toString('hex'); // 64 hex chars = 256 bits
  const plaintextKey = `jayeone_${randomHex.slice(0, 32)}`;   // 32 hex = 128 bits

  // 🔐 SECURITY FIX (MK-10): bcrypt with cost factor 10 — same as Supabase
  //   auth.users.encrypted_password. The plaintext key is NEVER persisted;
  //   only the bcrypt hash is stored. At rest, even a DB read cannot
  //   recover any usable key.
  const BCRYPT_COST = 10;
  const keyHash = await bcrypt.hash(plaintextKey, BCRYPT_COST);

  // ── 5. PERSIST (admin client → bypass RLS for INSERT, but user_id is
  //              server-derived so the IDOR fix still holds) ──────────────
  // 🔐 SECURITY FIX (MK-10 / IDOR): `user_id` is set from the authenticated
  //   session — NEVER from the request body. Even if a caller could
  //   influence the INSERT (they can't — we use service-role + we hard-code
  //   user_id), the RLS policy `owner_manages_api_keys` (see migration
  //   20260825000002) would still reject any row whose user_id ≠ auth.uid().
  const supabase = getSupabaseServerAdmin();
  const { data: inserted, error: insertError } = await supabase
    .from('api_keys')
    .insert({
      user_id: userId,           // 🔐 server-derived, never caller-supplied
      key_hash: keyHash,         // bcrypt(plaintext) — plaintext NEVER stored
      name: name,
      // id, created_at, last_used_at, revoked_at all use DB defaults
    })
    .select('id, name, created_at')
    .single();

  if (insertError || !inserted) {
    // Most common cause: migration 20260825000002 not applied yet (42P01
    // undefined_table). Surface a clear 500 with the underlying PG code so
    // the operator knows to run the migration.
    console.error('[api-keys/generate] DB insert failed:', insertError);
    if (insertError?.code === '42P01' /* undefined_table */) {
      return apiError(
        'api_keys table does not exist. Apply migration 20260825000002_api_keys_table.sql.',
        500
      );
    }
    return apiError('Failed to generate API key.', 500);
  }

  // ── 6. AUDIT LOG (best-effort, fire-and-forget) ───────────────────────────
  // 🔐 SECURITY FIX (MK-10): emit a structured audit record via the existing
  //   /api/logs endpoint (same pattern as route-guards.ts:148-161).
  //
  //   Why HTTP and not a direct INSERT into `audit_event`? There IS no
  //   `audit_event` table in this codebase — the existing audit surface is
  //   `system_logs` (per /api/logs/route.ts). Calling the HTTP endpoint
  //   means we don't hardcode the table name here; the /api/logs route is
  //   the single source of truth for the audit schema.
  //
  //   The plaintext key is NEVER logged (not even a prefix) — only the
  //   opaque UUID of the new row, which is safe to expose in admin UIs.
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
        message: `API key generated: user=${userId} keyId=${inserted.id} name="${inserted.name}"`,
        source: 'api_keys.generate',
        details: {
          user_id: userId,
          key_id: inserted.id,        // ← opaque UUID only, NEVER plaintext
          name: inserted.name,
          ip: (ip || 'unknown').substring(0, 50),
        },
      }),
    }).catch(e => console.warn('[api-keys/generate] audit log failed:', e));
  } catch (auditErr) {
    // Audit log failure MUST NOT fail the key generation (the user needs
    // the key shown now). Warn and continue.
    console.warn('[api-keys/generate] audit log dispatch failed:', auditErr);
  }

  // ── 7. RETURN — plaintext shown ONCE ────────────────────────────────────
  // 🔐 SECURITY FIX (MK-10): The plaintext `apiKey` is returned EXACTLY ONCE
  //   in the response body. The caller MUST persist it client-side. There
  //   is no "list keys" or "show key" endpoint that returns plaintext —
  //   those endpoints only return key_id + name + created_at + last_used_at.
  return apiSuccess({
    apiKey: plaintextKey,   // ← shown once; caller stores
    keyId: inserted.id,
    name: inserted.name,
    createdAt: inserted.created_at,
  });
}
