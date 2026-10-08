import { NextResponse, type NextRequest } from 'next/server';

const ADMIN_SESSION_COOKIE = "jayeone_admin_session";

// 🛡️ ZERO-TRUST WHITELIST 🛡️
const PUBLIC_ROUTES = [
  '/api/health',             // Health checks
  '/api/admin/auth',         // Login endpoint
  '/api/auth/',              // Farmer Auth endpoints
  '/api/public/',            // All public storefront/marketing endpoints
  '/api/sms-ingest',         // Twilio Webhooks
  '/api/orders/checkout',    // Stripe/Checkout initiation
  '/api/orders/payment-verify', // Stripe webhooks
  '/api/orders/track/public' // Public order tracking (rate-limited 10/min)
];

// HMAC-SHA256 Signed Cookie Verification (Edge Native Web Crypto)
async function verifyAdminSessionEdge(signedValue: string | undefined, secret: string | undefined): Promise<boolean> {
  if (!signedValue || signedValue.length > 512 || !secret) return false;
  const parts = signedValue.split('.');
  if (parts.length !== 2) return false;
  const [value, signature] = parts;
  if (!signature || signature.length > 512) return false;
  
  const valueParts = value.split(':');
  if (valueParts.length !== 2) return false;
  const [role, timestampStr] = valueParts;
  // F16 fix: the admin auth route signs `admin:${ts}` and the Node-side verifier
  // (route-guards.verifyAdminSession) requires role === 'admin'. This edge verifier
  // was the lone outlier demanding 'authenticated' - which nothing ever signs.
  if (role !== 'admin') return false;

  const timestamp = parseInt(timestampStr, 10);
  if (isNaN(timestamp) || Date.now() - timestamp > 8 * 60 * 60 * 1000) return false;

  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      enc.encode(secret),
      { name: "HMAC", hash: { name: "SHA-256" } },
      false,
      ["sign"]
    );
    const sigBuf = await crypto.subtle.sign(
      "HMAC",
      key,
      enc.encode(value)
    );
    const computedSignature = Array.from(new Uint8Array(sigBuf))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');

    const expectedHashBuf = await crypto.subtle.digest("SHA-256", enc.encode(computedSignature));
    const providedHashBuf = await crypto.subtle.digest("SHA-256", enc.encode(signature));

    const expectedHash = Array.from(new Uint8Array(expectedHashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
    const providedHash = Array.from(new Uint8Array(providedHashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');

    return expectedHash === providedHash;
  } catch {
    return false;
  }
}

export async function middleware(request: NextRequest) {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-correlation-id',
  };

  if (request.method === 'OPTIONS') {
    return NextResponse.json({}, { headers: corsHeaders });
  }

  const { pathname } = request.nextUrl;
  const correlationId = request.headers.get("x-correlation-id") || `corr_${Math.random().toString(36).substring(2, 11)}`;

  const isAdminPage = pathname.startsWith('/admin') && pathname !== '/admin' && pathname !== '/admin/';
  const isAdminApi = pathname.startsWith('/api/admin') && pathname !== '/api/admin/auth';

  if (isAdminPage || isAdminApi) {
    const sessionCookie = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const secret = process.env.ADMIN_SESSION_SECRET;
    if (!secret) throw new Error('[Admin Auth] ADMIN_SESSION_SECRET env var not set. Cannot proceed.');

    const isValid = await verifyAdminSessionEdge(sessionCookie, secret);

    if (!isValid) {
      if (isAdminApi) {
        return NextResponse.json(
          { success: false, error: "Unauthorized" },
          { status: 401 }
        );
      } else {
        const loginUrl = new URL('/admin', request.nextUrl.origin);
        return NextResponse.redirect(loginUrl);
      }
    }
  }

  // Segment-exact matching: a route matches itself or its children only —
  // prevents prefix collisions like /api/orders/track/publicX sneaking in.
  const isPublic = PUBLIC_ROUTES.some(route =>
    pathname === route || pathname.startsWith(route.endsWith('/') ? route : route + '/')
  );
  if (pathname.startsWith('/api/') && !isAdminApi && !isPublic) {
    const hasCookie = request.cookies.has(ADMIN_SESSION_COOKIE);
    
    let isBearerValid = false;
    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      // Import dynamically to avoid top-level issues in edge middleware if any
      const { getAuthenticatedUser } = await import('@/lib/security/auth-utils');
      const user = await getAuthenticatedUser(request);
      if (user) {
        isBearerValid = true;
      }
    }
    
    if (!isBearerValid && !hasCookie) {
      return NextResponse.json(
        { error: "Unauthorized Access Blocked by Zero-Trust Proxy" }, 
        { status: 401 }
      );
    }
  }

  const response = NextResponse.next();
  response.headers.set('x-correlation-id', correlationId);
  response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('X-Permitted-Cross-Domain-Policies', 'none');
  
  // Apply CORS headers to actual response
  Object.entries(corsHeaders).forEach(([key, value]) => {
    response.headers.set(key, value);
  });

  return response;
}

export async function proxy(request: NextRequest) {
  return middleware(request);
}

export default middleware;

export const config = {
  matcher: [
    '/admin/:path*',
    '/api/admin/:path*',
    '/api/:path*',
  ]
};
