import { NextRequest, NextResponse } from 'next/server';

export interface TraceLogger {
    traceId: string;
    info:  (msg: string, data?: object) => void;
    warn:  (msg: string, data?: object) => void;
    error: (msg: string, err?: Error)   => void;
}

export function createTraceLogger(req: NextRequest): TraceLogger {
    const traceId = req.headers.get('x-trace-id') ?? crypto.randomUUID();
    const log = (level: string, msg: string, data?: object) =>
        console.warn(JSON.stringify({ traceId, level, msg, ts: Date.now(), ...data }));
    return {
        traceId,
        info:  (msg, data) => log('INFO',  msg, data),
        warn:  (msg, data) => log('WARN',  msg, data),
        error: (msg, err)  => log('ERROR', msg, { stack: err?.stack }),
    };
}

/** Attach traceId to outgoing response headers */
export function withTraceHeader(response: NextResponse, traceId: string): NextResponse {
    response.headers.set('x-trace-id', traceId);
    return response;
}
