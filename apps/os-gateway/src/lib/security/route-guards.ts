import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import type { User } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { getClientIP } from './ip-utils';
import { timingSafeCompare } from './timing-safe-compare';

const ADMIN_SESSION_COOKIE = "jayeone_admin_session";

/**
 * Hardens the legacy admin session using a server-side signature.
 */
export async function signAdminSession(value: string): Promise<string> {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret) {
    throw new Error("[RouteGuard] ADMIN_SESSION_SECRET is not configured. Security breach prevented.");
  }
  
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: { name: "SHA-256" } },
    false,
    ["sign"]
  );
  
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(value));
  const sigHex = Array.from(new Uint8Array(sigBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
  
  return `${value}.${sigHex}`;
}

export async function verifyAdminSession(signedValue: string | undefined): Promise<boolean> {
  if (!signedValue || signedValue.length > 512) return false;
  
  const [value, signature] = signedValue.split('.');
  if (!value || !signature || signature.length > 512) return false;
  
  let expectedSignature: string;
  try {
    const signed = await signAdminSession(value);
    expectedSignature = signed.split('.')[1];
  } catch (e) {
    return false;
  }
  
  if (!(await timingSafeCompare(expectedSignature, signature))) return false;
  
  const [role, timestampStr] = value.split(':');
  if (role !== 'admin' || !timestampStr) return false;
  
  const timestamp = parseInt(timestampStr, 10);
  if (isNaN(timestamp)) return false;
  
  return (Date.now() - timestamp) <= 8 * 60 * 60 * 1000;
}

export async function getSupabaseServerClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          cookieStore.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          cookieStore.set({ name, value: '', ...options });
        },
      },
    }
  );
}

export async function hasAdminSession(req: NextRequest): Promise<boolean> {
  // 1. Check Legacy Signed Cookie
  const legacyCookie = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  if (await verifyAdminSession(legacyCookie)) return true;

  // 2. Check Supabase Session + RBAC Role
  const supabase = await getSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  
  if (user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();
    
    return profile?.role === 'admin';
  }

  return false;
}

export async function requireAdminSession(req: NextRequest): Promise<NextResponse | null> {
  if (await hasAdminSession(req)) {
    return null;
  }
  return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
}

interface RoleSession {
  user: User;
  client: Awaited<ReturnType<typeof getSupabaseServerClient>>;
}

export async function requireRole(req: NextRequest, allowedRoles: string[]): Promise<NextResponse | null>;
export async function requireRole(req: NextRequest, allowedRoles: string[], includeSession: true): Promise<NextResponse | RoleSession>;
export async function requireRole(
  req: NextRequest,
  allowedRoles: string[],
  includeSession = false,
): Promise<NextResponse | RoleSession | null> {
  // 🔐 N-3 FIX (audit 2026-08-25): The native app authenticates via a Bearer JWT
  // stored in Capacitor localStorage — there are no gateway cookies in the
  // WebView. The original implementation only read the cookie session via
  // getSupabaseServerClient(), so every bearer-authenticated mobile call to a
  // requireFarmerSession / requireCustomerSession / requireRole route 401'd in
  // production. 19 routes were affected (arbiter scan, produce listing,
  // checkout/track, video upload, voice flows). This bearer fallback mirrors
  // requireUserSession / requireReviewerSession.
  let user: User | null = null;
  // authedClient is the supabase client authenticated AS the resolved user —
  // either the cookie-bound SSR client (web) or a fresh bearer-authed client
  // (mobile). Used for both getUser() and the profile lookup so RLS allows the
  // user to read their own profile row.
  let authedClient: RoleSession['client'] | null = null;

  // 1. Cookie session (web flow)
  try {
    authedClient = await getSupabaseServerClient();
    ({ data: { user } } = await authedClient.auth.getUser());
  } catch {
    // No cookie session — fall through to the bearer path.
  }

  // 2. Bearer fallback (mobile / API flow)
  if (!user) {
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) {
      return NextResponse.json({ success: false, error: "Authentication required" }, { status: 401 });
    }
    authedClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { global: { headers: { Authorization: `Bearer ${token}` } } }
    );
    const { data, error } = await authedClient.auth.getUser();
    if (error || !data.user) {
      return NextResponse.json({ success: false, error: "Authentication required" }, { status: 401 });
    }
    user = data.user;
  }

  if (!user || !authedClient) {
    return NextResponse.json({ success: false, error: "Authentication required" }, { status: 401 });
  }

  // 3. Role lookup — via the authed client (cookie or bearer) so RLS permits
  // the user to read their own profile row.
  const { data: profile, error: profileError } = await authedClient
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (includeSession && profileError && profileError.code !== 'PGRST116') {
    return NextResponse.json({ success: false, error: "Could not verify the account role" }, { status: 500 });
  }

  if (!profile || !allowedRoles.includes(profile.role)) {
    return NextResponse.json({ success: false, error: "Insufficient permissions" }, { status: 403 });
  }

  return includeSession ? { user, client: authedClient } : null;
}

export async function requireCronSecret(req: NextRequest): Promise<NextResponse | null> {
  const configuredSecret = process.env.CRON_SECRET;
  if (!configuredSecret) {
    console.error("[RouteGuard] CRON_SECRET is not configured.");
    return NextResponse.json({ success: false, error: "Server misconfigured" }, { status: 503 });
  }

  const authHeader = req.headers.get("authorization");
  const isMatch = await timingSafeCompare(`Bearer ${configuredSecret}`, authHeader);
  
  if (!isMatch) {
    // 🛡️ SECURITY AUDIT LOG
    const rawIp = getClientIP(req);
    const ip = rawIp ? rawIp.replace(/[\r\n\t]/g, '').substring(0, 50) : 'unknown';
    console.warn(`[Security] Unauthorized cron access attempt from ${ip}`);
    
    // Internal Audit Log (Non-blocking)
    const gatewayUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
    fetch(`${gatewayUrl}/api/logs`, {
        method: 'POST',
        headers: { 
            'Content-Type': 'application/json',
            'x-system-secret': configuredSecret 
        },
        body: JSON.stringify({
            level: 'SECURITY',
            message: `Unauthorized cron access attempt from ${ip.substring(0, 50)}`,
            source: 'requireCronSecret',
            details: { ip: ip.substring(0, 50) }
        })
    }).catch(e => console.warn('[RouteGuard] Audit log failed for cron access attempt:', e));

    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  return null;
}


/**
 * 🛡️ REVIEWER AUTH GUARD (Phase 9 - Hardened)
 * Resolves a Supabase user from a Bearer JWT and verifies they have
 * the 'reviewer' or 'admin' role in app_metadata.
 */
export async function requireReviewerSession(
    req: NextRequest
): Promise<{ user: User } | NextResponse> {
    const token = req.headers.get('Authorization')?.replace('Bearer ', '');
    if (!token) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { global: { headers: { Authorization: `Bearer ${token}` } } }
    );

    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const role = user.app_metadata?.role;
    if (role !== 'reviewer' && role !== 'admin') {
        const rawIp = getClientIP(req);
        const ip = rawIp ? rawIp.replace(/[\r\n\t]/g, '').substring(0, 50) : 'unknown';
        console.warn(`[Security] Forbidden access attempt by ${user.email} (Role: ${role}) from ${ip}`);
        
        // Internal Audit Log (Non-blocking)
        const gatewayUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
        fetch(`${gatewayUrl}/api/logs`, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'x-system-secret': process.env.CRON_SECRET || ''
            },
            body: JSON.stringify({
                level: 'SECURITY',
                message: `Forbidden access attempt by ${user.email}`,
                source: 'requireReviewerSession',
                details: { role, ip: ip.substring(0, 50), user_id: user.id }
            })
        }).catch(e => console.warn('[RouteGuard] Audit log failed for reviewer auth rejection:', e));

        return NextResponse.json({ success: false, error: 'Forbidden: Reviewer role required' }, { status: 403 });
    }

    return { user };
}


export async function requireFarmerSession(req: NextRequest): Promise<NextResponse | null> {
  return requireRole(req, ['farmer']);
}

export async function requireCustomerSession(req: NextRequest): Promise<NextResponse | null>;
export async function requireCustomerSession(req: NextRequest, includeSession: true): Promise<NextResponse | RoleSession>;
export async function requireCustomerSession(req: NextRequest, includeSession = false) {
  if (includeSession) return requireRole(req, ['customer'], true);
  return requireRole(req, ['customer']);
}

export async function requireUserSession(
    req: NextRequest
): Promise<{ user: User } | NextResponse> {
    // 1. Try cookie-based session (web)
    try {
        const supabase = await getSupabaseServerClient();
        const { data: { user: cookieUser } } = await supabase.auth.getUser();
        if (cookieUser) return { user: cookieUser };
    } catch {
        // Fall through to bearer token
    }
    
    // 2. Fall back to Bearer token (Mobile / API)
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) {
        return NextResponse.json({ success: false, error: 'Unauthorized: Session required' }, { status: 401 });
    }
    
    const client = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { global: { headers: { Authorization: `Bearer ${token}` } } }
    );
    
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) {
        return NextResponse.json({ success: false, error: 'Unauthorized: Invalid token' }, { status: 401 });
    }
    
    return { user };
}

export async function requireCustomerOrBearerSession(
    req: NextRequest
): Promise<{ user: User } | NextResponse> {
    // 1. Try cookie-based session (web)
    const supabase = await getSupabaseServerClient();
    const { data: { user: cookieUser } } = await supabase.auth.getUser();
    if (cookieUser) {
        const profile = await supabase.from('profiles').select('role').eq('id', cookieUser.id).single();
        if (profile.data?.role === 'customer') return { user: cookieUser };
    }
    
    // 2. Fall back to Bearer token (React Native)
    const token = req.headers.get('Authorization')?.replace('Bearer ', '');
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    
    const adminClient = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { global: { headers: { Authorization: `Bearer ${token}` } } }
    );
    
    const { data: { user }, error } = await adminClient.auth.getUser();
    if (error || !user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    
    return { user };
}
