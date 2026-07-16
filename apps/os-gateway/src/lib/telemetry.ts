import { NextRequest } from "next/server";

export function getCorrelationId(req: NextRequest | Request): string {
    const existingId = (req instanceof NextRequest) 
        ? req.headers.get("x-correlation-id") 
        : (req as Request).headers.get("x-correlation-id");
    
    return existingId || `corr_${Math.random().toString(36).substring(2, 11)}`;
}

export const logger = {
    info: (message: string, context?: any) => {
        console.info(JSON.stringify({ level: 'INFO', message, ...context, timestamp: new Date().toISOString() }));
    },
    warn: (message: string, context?: any) => {
        console.warn(JSON.stringify({ level: 'WARN', message, ...context, timestamp: new Date().toISOString() }));
    },
    error: (message: string, context?: any) => {
        console.error(JSON.stringify({ level: 'ERROR', message, ...context, timestamp: new Date().toISOString() }));
    }
};
