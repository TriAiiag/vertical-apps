import { NextResponse, type NextRequest } from 'next/server';

const ADMIN_SESSION_COOKIE = "jayeone_admin_session";

// 🛡️ ZERO-TRUST WHITELIST 🛡️
// Only explicitly whitelisted routes can bypass the Edge Security check.
const PUBLIC_ROUTES = [
  '/api/health',             // Health checks
  '/api/admin/auth',         // Login endpoint
  '/api/public/',            // All public storefront/marketing endpoints
  '/api/sms-ingest',         // Twilio Webhooks
  '/api/orders/checkout',    // Stripe/Checkout initiation
  '/api/orders/payment-verify' // Stripe webhooks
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
  if (role !== 'authenticated') return false;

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
  const { pathname } = request.nextUrl;
  const correlationId = request.headers.get("x-correlation-id") || `corr_${Math.random().toString(36).substring(2, 11)}`;

  // 1. 🛡️ ADMIN SESSION SECURITY GATE (High Performance Edge HMAC validation)
  const isAdminPage = pathname.startsWith('/admin') && pathname !== '/admin' && pathname !== '/admin/';
  const isAdminApi = pathname.startsWith('/api/admin') && pathname !== '/api/admin/auth';

  if (isAdminPage || isAdminApi) {
    const sessionCookie = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const secret = process.env.ADMIN_SESSION_SECRET;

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

  // 2. 🛡️ ZERO-TRUST GENERAL API AUTH GUARD
  const isPublic = PUBLIC_ROUTES.some(route => pathname.startsWith(route));
  if (pathname.startsWith('/api/') && !isAdminApi && !isPublic) {
    const hasAuthHeader = request.headers.has('Authorization') || request.headers.has('authorization');
    const hasCookie = request.cookies.has(ADMIN_SESSION_COOKIE);
    
    if (!hasAuthHeader && !hasCookie) {
      return NextResponse.json(
        { error: "Unauthorized Access Blocked by Zero-Trust Proxy" }, 
        { status: 401 }
      );
    }
  }

  // Create standard response
  const response = NextResponse.next();

  // Inject correlation ID into response headers
  response.headers.set('x-correlation-id', correlationId);

  // 🛡️ SECURITY HEADERS
  response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('X-Permitted-Cross-Domain-Policies', 'none');

  return response;
}

export const config = {
  matcher: [
    '/admin/:path*',
    '/api/admin/:path*',
    '/api/:path*',
  ]
};
