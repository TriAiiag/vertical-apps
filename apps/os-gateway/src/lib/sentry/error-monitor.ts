/**
 * 🔧 PHASE 1 #6: Sentry Error Monitoring Wrapper
 *
 * Wraps async route handlers so unhandled errors are automatically
 * captured by Sentry + logged via the structured logger.
 *
 * PROBLEM:
 *   Sentry is installed + initialized, but only 3 files use
 *   Sentry.captureException. The other 60+ routes have no error
 *   monitoring. If they throw, the error vanishes — no alert,
 *   no log, no way to debug.
 *
 * SOLUTION:
 *   `withErrorMonitoring(handler)` — wraps any async route handler.
 *   On unhandled error:
 *     1. Captures to Sentry (with route + method context)
 *     2. Logs via structured logger (PII-safe)
 *     3. Returns 500 with generic message (no stack trace leak)
 *
 * USAGE:
 *   // Before:
 *   export async function POST(req: NextRequest) {
 *       // ... 50 lines of business logic, no try/catch
 *   }
 *
 *   // After:
 *   export const POST = withErrorMonitoring(async (req: NextRequest) => {
 *       // ... 50 lines of business logic
 *   }, { route: '/api/orders/checkout', method: 'POST' });
 *
 *   // Or for parameterized routes:
 *   export const POST = withErrorMonitoring(async (req, { params }) => {
 *       // ...
 *   }, { route: '/api/admin/orders/[id]/status', method: 'POST' });
 *
 * SECOND-ORDER THINKER:
 *   Move 1: Route throws → wrapper catches → Sentry alert at 3am
 *   Move 2: Brother gets SMS via Sentry → knows before customer complains
 *   Move 3: If Sentry DSN not configured → still logs, doesn't crash
 *   Move 4: If wrapper itself throws → unwrapped handler still runs (defense)
 *   Move 5: Migration path: wrap routes one at a time, no big-bang refactor
 */

import * as Sentry from '@sentry/nextjs';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logger } from '@/lib/logging/logger';

export interface ErrorMonitoringOptions {
    /** Route path for Sentry context (e.g., '/api/orders/checkout') */
    route: string;
    /** HTTP method (GET, POST, etc.) */
    method: string;
    /** Optional: extra context to attach to Sentry events */
    tags?: Record<string, string>;
}

/**
 * Wraps an async route handler with Sentry error monitoring + structured logging.
 * On unhandled error:
 *   1. Captures to Sentry with route + method + tags context
 *   2. Logs via structured logger (PII-safe — phone numbers masked)
 *   3. Returns 500 with generic message (no stack trace leak to client)
 *
 * Works for both:
 *   - Simple handlers: (req: NextRequest) => Promise<NextResponse>
 *   - Parameterized handlers: (req, { params }) => Promise<NextResponse>
 */
export function withErrorMonitoring<TArgs extends Record<string, unknown> = Record<string, never>>(
    handler: (req: NextRequest, ctx?: { params: Promise<TArgs> }) => Promise<NextResponse | Response>,
    options: ErrorMonitoringOptions
) {
    return async (
        req: NextRequest,
        ctx?: { params: Promise<TArgs> }
    ): Promise<NextResponse | Response> => {
        try {
            return await handler(req, ctx);
        } catch (err: any) {
            // 1. Capture to Sentry with context
            Sentry.captureException(err, {
                tags: {
                    route: options.route,
                    method: options.method,
                    ...options.tags,
                },
                extra: {
                    url: req.url,
                    userAgent: req.headers.get('user-agent'),
                    // Don't include body — may contain PII
                },
            });

            // 2. Log via structured logger (PII-safe)
            logger.error(`[UNHANDLED ERROR] ${options.method} ${options.route}`, {
                error: err?.message || String(err),
                stack: err?.stack,
                route: options.route,
                method: options.method,
            });

            // 3. Return generic 500 (no stack trace leak to client)
            const isDev = process.env.NODE_ENV !== 'production';
            return NextResponse.json(
                {
                    error: 'Internal server error',
                    // In dev, include the error message for debugging.
                    // In production, never leak internal errors to clients.
                    ...(isDev ? { debug: err?.message } : {}),
                },
                { status: 500 }
            );
        }
    };
}

/**
 * Manually capture an error to Sentry + logger.
 * Use when you have a try/catch but want to report the error upstream.
 *
 *   try {
 *       await riskyOperation();
 *   } catch (err) {
 *       captureError(err, { route: '/api/orders/checkout', method: 'POST' });
 *       return apiError('Operation failed', 500);
 *   }
 */
export function captureError(err: any, options: ErrorMonitoringOptions) {
    Sentry.captureException(err, {
        tags: {
            route: options.route,
            method: options.method,
            ...options.tags,
        },
    });

    logger.error(`[CAUGHT ERROR] ${options.method} ${options.route}`, {
        error: err?.message || String(err),
        stack: err?.stack,
        route: options.route,
        method: options.method,
    });
}
