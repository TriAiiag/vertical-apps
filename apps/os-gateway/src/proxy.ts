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
  '/api/orders/track/public', // Public order tracking (rate-limited 10/min)
  '/api/orders/webhook',      // Razorpay server-to-server webhook (route self-verifies HMAC-SHA256 signature)
  '/api/store/voice-command', // Storefront Voice Assistant (internally rate-limited 20/min)
  '/api/whisper/detect',      // Audio speech recognition detection (internally rate-limited 10/min)
  '/api/wishlist',            // Storefront guest wishlist (internally rate-limited 20/min)
  '/api/geo-cache',            // Geocoding cache read/write (cache-semantic)
  '/api/ui-strings',           // i18n translations for the farmer app (public read, RLS-public table)
  // W1 r180 (r179 Shadow D M5 + chair census): the storefront cart drawer
  // (cart-drawer.tsx handleApplyCoupon) calls this route during customer
  // checkout with no admin cookie — the zero-trust edge gate 401'd every
  // honest customer (feature silently dead in production) while any client
  // sending a cookie NAMED jayeone_admin_session passed through. Public by
  // design: the route self-defends with a 5/min per-IP limit (identity now
  // real via the r180 ip-utils platform-header fix).
  '/api/discount/validate'    // Storefront coupon validation (rate-limited 5/min/IP)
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

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function middleware(request: NextRequest) {

  const origin = request.headers.get('origin') || '';
  const allowedOrigins = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.NEXT_PUBLIC_CUSTOMER_APP_URL,
    process.env.NEXT_PUBLIC_FARMER_APP_URL,
    'http://localhost:5173',
    'capacitor://localhost',
    'http://localhost',
    'https://localhost'
  ].filter(Boolean);

  const isAllowedOrigin = allowedOrigins.includes(origin);
  const corsHeaders: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-correlation-id',
    // RC-5: ACAO presence varies with the request Origin, so every cache in
    // the path must key on it — set unconditionally, preflight included.
    'Vary': 'Origin',
  };
  if (isAllowedOrigin && origin) {
    corsHeaders['Access-Control-Allow-Origin'] = origin;
  }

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
      const token = authHeader.slice('Bearer '.length);
      // Cron lanes (GitHub Actions / Vercel) authenticate with the raw CRON_SECRET
      // bearer - a Supabase JWT will never match. Accept it at the edge ONLY for
      // /api/cron/*; requireCronSecret re-verifies timing-safely inside each route,
      // so this pass-through is not an auth grant.
      let isCronBearer = false;
      if (pathname.startsWith('/api/cron/')) {
        const cronSecret = process.env.CRON_SECRET;
        // Hash both sides before comparing (constant-length hex) - avoids a
        // length/timing oracle on the raw secret at the edge.
        isCronBearer = !!cronSecret && (await sha256Hex(token)) === (await sha256Hex(cronSecret));
      }
      if (isCronBearer) {
        isBearerValid = true;
      } else {
        // Import dynamically to avoid top-level issues in edge middleware if any
        const { getAuthenticatedUser } = await import('@/lib/security/auth-utils');
        const user = await getAuthenticatedUser(request);
        if (user) {
          isBearerValid = true;
        }
      }
    }
    
    // Logs lane (r133, #103): the server-side SECURITY audit writes
    // (route-guards requireCronSecret) authenticate with the x-system-secret
    // header. The /api/logs route re-verifies the same secret timing-safely
    // inside — this pass-through is not an auth grant (same pattern as the
    // cron bearer above). This was the code-level root cause of r131's
    // "SECURITY rows never landing" finding.
    if (pathname === '/api/logs') {
      const presentedSecret = request.headers.get('x-system-secret');
      const expectedSecret = process.env.CRON_SECRET;
      if (presentedSecret && expectedSecret &&
          (await sha256Hex(presentedSecret)) === (await sha256Hex(expectedSecret))) {
        isBearerValid = true;
      }
    }

    // Forward the two buyer routes' SSR cookie transport to their own role
    // guard. Cookie presence only selects that transport, never an identity.
    const isBuyerOrderRoute = pathname === '/api/orders/status' || pathname === '/api/orders/track';
    const hasBuyerSessionCookie = isBuyerOrderRoute && request.cookies.getAll()
      .some(({ name }) => /^sb-.+-auth-token(?:\.\d+)?$/.test(name));

    if (!isBearerValid && !hasCookie && !hasBuyerSessionCookie) {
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
  const isReceiptPage = pathname.startsWith('/store/receipt/') || pathname === '/api/public/order-receipt';
  response.headers.set('Referrer-Policy', isReceiptPage ? 'no-referrer' : 'strict-origin-when-cross-origin');
  if (isReceiptPage) response.headers.set('Cache-Control', 'private, no-store');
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
    '/store/receipt/:path*',
  ]
};
