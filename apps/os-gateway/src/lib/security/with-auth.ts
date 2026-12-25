import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import type { User } from '@supabase/supabase-js';

// =====================================================================
// WO-IC-001 FINAL (T4) — dual capability + provenance containment.
// Authority: #145/7196510756 (binding owner dual-capability ruling),
// #145/7198295045. Companion file: route-guards.ts is the Codex #187
// shared file and is intentionally NOT modified here; its
// requireCustomerSession dual-role admission and
// requireCustomerOrBearerSession bearer role check follow the explicit
// handoff/base per #145/7198295045.
//
// Binding ruling implemented here:
//   - Buyer-scoped guards (withCustomerAuth) admit role IN
//     ('customer','farmer') — a farmer is a superset of a buyer and
//     promotion must never revoke buying capability. The session carries
//     the caller's REAL resolved role (never relabels farmer as customer).
//   - Seller-scoped guards (withFarmerAuth) stay strictly
//     role === 'farmer' AND require an actual unique non-held farmer
//     provenance mapping (farmers.user_id = caller, provenance_class IN
//     ('verified_real','post_containment_auth')). NULL/synthetic/unknown
//     provenance = HELD = 403.
//   - No admin/reviewer/unknown/NULL role reaches either lane; profile
//     lookups are checked (missing profile row -> 403, lookup contract
//     preserved from the pre-T4 route).
// =====================================================================

export interface AuthenticatedSession {
  userId: string;
  user: User;
  role: 'farmer' | 'customer' | 'admin';
}

type AuthResult =
  | { ok: true; value: AuthenticatedSession }
  | { ok: false; error: NextResponse };

// Lazy anon client (per lib/supabase.ts guidance: a module-scope
// createClient would run at BUILD time with env vars absent, silently
// producing a placeholder-credential client). Created on first auth call.
let _anonClient: ReturnType<typeof createClient> | null = null;
function getAnonClient(): ReturnType<typeof createClient> {
  if (!_anonClient) {
    _anonClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
  }
  return _anonClient;
}

/** Provenance classes permitted to act in the seller lane. */
const NON_HELD_PROVENANCE = new Set(['verified_real', 'post_containment_auth']);

async function authenticate(
  req: Request,
  expectedRoles: ReadonlyArray<'farmer' | 'customer' | 'admin'>,
  options?: { requireNonHeldFarmerProvenance?: boolean }
): Promise<AuthResult> {
  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return {
      ok: false,
      error: NextResponse.json({ error: 'Missing authorization' }, { status: 401 }),
    };
  }

  const token = authHeader.replace('Bearer ', '');
  const { data, error } = await getAnonClient().auth.getUser(token);

  if (error || !data.user) {
    return {
      ok: false,
      error: NextResponse.json({ error: 'Invalid session' }, { status: 401 }),
    };
  }

  const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('role')
    .eq('id', data.user.id)
    .single();

  if (!profile?.role) {
    return {
      ok: false,
      error: NextResponse.json({ error: 'Role not configured' }, { status: 403 }),
    };
  }

  const userRole = profile.role;

  // Dual-capability ruling: buyer lanes admit customer OR farmer; seller
  // lanes stay farmer-only. Everything else (admin/reviewer/unknown/NULL)
  // fails closed. The resolved role is preserved downstream — a farmer
  // session is never relabeled as customer.
  if (!expectedRoles.includes(userRole)) {
    return {
      ok: false,
      error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    };
  }

  // Seller lanes additionally require an actual non-held farmer
  // provenance mapping bound to this auth identity.
  if (options?.requireNonHeldFarmerProvenance) {
    const { data: farmerRow, error: farmerError } = await supabaseAdmin
      .from('farmers')
      .select('id, provenance_class')
      .eq('user_id', data.user.id)
      .maybeSingle();

    if (farmerError) {
      return {
        ok: false,
        error: NextResponse.json({ error: 'Farmer provenance lookup failed' }, { status: 500 }),
      };
    }
    if (!farmerRow) {
      return {
        ok: false,
        error: NextResponse.json({ error: 'No farmer record linked to this identity' }, { status: 403 }),
      };
    }
    const provenance = farmerRow.provenance_class ?? null;
    if (!NON_HELD_PROVENANCE.has(provenance ?? '')) {
      return {
        ok: false,
        error: NextResponse.json({ error: 'Farmer record is held pending owner classification' }, { status: 403 }),
      };
    }
  }

  return {
    ok: true,
    value: { userId: data.user.id, user: data.user, role: userRole as 'farmer' | 'customer' | 'admin' },
  };
}

type Handler = (
  session: AuthenticatedSession,
  req: NextRequest,
  ctx?: unknown
) => Promise<Response>;

export function withFarmerAuth(handler: Handler) {
  return async (req: NextRequest, ctx?: unknown): Promise<Response> => {
    // Seller lane: farmer role ONLY + non-held provenance mapping.
    const result = await authenticate(req, ['farmer'], {
      requireNonHeldFarmerProvenance: true,
    });
    if (!result.ok) return result.error;
    return handler(result.value, req, ctx);
  };
}

export function withCustomerAuth(handler: Handler) {
  return async (req: NextRequest, ctx?: unknown): Promise<Response> => {
    // Buyer lane: customer OR farmer (farmer is a superset of buyer).
    const result = await authenticate(req, ['customer', 'farmer']);
    if (!result.ok) return result.error;
    return handler(result.value, req, ctx);
  };
}

export function withAdminAuth(handler: Handler) {
  return async (req: NextRequest, ctx?: unknown): Promise<Response> => {
    const result = await authenticate(req, ['admin']);
    if (!result.ok) return result.error;
    return handler(result.value, req, ctx);
  };
}
