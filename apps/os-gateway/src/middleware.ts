import { NextResponse, type NextRequest } from 'next/server';
import { getCorrelationId, logger } from './lib/telemetry';
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getClientIP } from './lib/security/ip-utils';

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

// 🛡️ Safe initialization of Distributed Rate Limiter
let ratelimit: Ratelimit | null = null;
try {
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    ratelimit = new Ratelimit({
      redis: Redis.fromEnv(),
      limiter: Ratelimit.slidingWindow(10, "10 s"),
      analytics: true,
      prefix: "@upstash/ratelimit",
    });
  }
} catch (err) {
  console.warn("[Proxy] Failed to initialize Upstash Redis rate limiter:", err);
}

// HMAC-SHA256 Signed Cookie Verification (Edge Compatible)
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

  // FinOps Optimized: Pre-image resistance prevents reversing the original signature,
  // so a standard unkeyed SHA-256 hash comparison is mathematically timing-safe and computationally cheaper.
  const expectedHashBuf = await crypto.subtle.digest("SHA-256", enc.encode(computedSignature));
  const providedHashBuf = await crypto.subtle.digest("SHA-256", enc.encode(signature));

  const expectedHash = Array.from(new Uint8Array(expectedHashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
  const providedHash = Array.from(new Uint8Array(providedHashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');

  return expectedHash === providedHash;
}

export async function middleware(request: NextRequest) {
  const correlationId = getCorrelationId(request);
  const { pathname } = request.nextUrl;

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
        // Redirect page visits back to the login screen (/admin)
        const loginUrl = new URL('/admin', request.nextUrl.origin);
        return NextResponse.redirect(loginUrl);
      }
    }
  }

  // 2. 🛡️ DISTRIBUTED RATE LIMITING (Sliding window via Upstash)
  if (ratelimit) {
    const ip = getClientIP(request);
    try {
      const { success, limit, reset, remaining } = await ratelimit.limit(ip);
      if (!success) {
        logger.warn(`Rate limit exceeded for IP: ${ip}`, { correlationId });
        return new NextResponse(
          JSON.stringify({ 
            error: "Pulse overload. Please slow down.",
            limit,
            reset,
            remaining
          }), 
          { 
            status: 429, 
            headers: { 
              'Content-Type': 'application/json',
              'X-RateLimit-Limit': limit.toString(),
              'X-RateLimit-Remaining': remaining.toString(),
              'X-RateLimit-Reset': reset.toString(),
            } 
          }
        );
      }
    } catch (err) {
      logger.error("Rate limiter check failed", { error: String(err), correlationId });
    }
  }

  // Log incoming request
  logger.info(`Incoming ${request.method} ${pathname}`, {
    correlationId,
    ip: getClientIP(request)
  });

  // 3. 🛡️ MANDATORY SECURITY CONTEXT & PAYLOAD LIMITS FOR API ARBITER
  if (pathname.startsWith('/api/arbiter')) {
    if (!correlationId) {
      return new NextResponse(
        JSON.stringify({ error: "Missing Security Context." }), 
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Payload Size Guard (Phase G3: SOLID SRP)
    const isChunked = request.headers.get('transfer-encoding') === 'chunked';
    const contentLength = parseInt(request.headers.get('content-length') || '0');
    if (isChunked || contentLength > 8 * 1024 * 1024) {
      return new NextResponse(
        JSON.stringify({ error: "Payload too large or chunked encoding not allowed." }), 
        { status: 413, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  // 4. 🛡️ ZERO-TRUST GENERAL API AUTH GUARD
  const isPublic = PUBLIC_ROUTES.some(route => pathname.startsWith(route));
  if (pathname.startsWith('/api/') && !isAdminApi && !isPublic) {
    // We must ensure they have some form of auth (Cron token, Admin Cookie, or Supabase User).
    // Note: Edge middleware doesn't easily support @supabase/ssr getUser, so we rely on 
    // down-stream route guards (like requireRole or requireReviewerSession) for specific RBAC.
    // However, if they don't even have an 'Authorization' header or the admin cookie, we can drop them early.
    const hasAuthHeader = request.headers.has('Authorization') || request.headers.has('authorization');
    const hasCookie = request.cookies.has(ADMIN_SESSION_COOKIE);
    
    if (!hasAuthHeader && !hasCookie) {
      logger.warn(`Blocked unauthenticated API access attempt to ${pathname}`, { correlationId });
      return new NextResponse(
        JSON.stringify({ error: "Unauthorized Access Blocked by Zero-Trust Proxy" }), 
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  // Create standard response
  const response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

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
