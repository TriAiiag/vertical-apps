import { NextResponse } from "next/server";

/**
 * Standardized API response helpers.
 *
 * Before this file existed, every route hand-rolled the same
 * `NextResponse.json({ success, error }, { status })` shape.
 * Using these helpers keeps the contract consistent and cuts
 * boilerplate in every route.
 */

export function apiSuccess<T extends Record<string, unknown>>(data?: T) {
    return NextResponse.json({ success: true, ...data });
}

export function apiError(message: string, status = 500) {
    return NextResponse.json(
        { success: false, error: message },
        {
            status,
            headers: { 'Cache-Control': 'no-store' }
        }
    );
}

type RouteHandler = (req: Request) => Promise<NextResponse>;

/**
 * Wraps a Next.js route handler with standardized error handling.
 * Catches any thrown error and returns a consistent 500 response
 * with structured JSON, replacing the duplicated try/catch pattern
 * found in 20+ route files.
 */
export function withErrorHandler(tag: string, handler: RouteHandler): RouteHandler {
    return async (req: Request) => {
        try {
            return await handler(req);
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : "Internal server error";
            console.error(`[${tag}]`, err);
            return apiError(message, 500);
        }
    };
}
