/**
 * dY"  PHASE 1 #5: Structured Logger (PII-safe)
 *
 * Wraps console.* with:
 *   - JSON structured output (parseable by Vercel/CloudWatch/Datadog)
 *   - PII redaction (phone numbers, emails, tokens automatically masked)
 *   - Log levels (debug, info, warn, error)
 *   - Correlation ID support (pass requestId for tracing across routes)
 *   - Timestamp (ISO 8601)
 *
 * WHY NOT PINO (Tech Radar APPROVED):
 *   pino is the professional choice and we should upgrade to it.
 *   But for Phase 1, a zero-dep wrapper gets 80% of the value:
 *   structured JSON + PII redaction + levels. Call sites use the same
 *   API (logger.info, logger.error), so upgrading to pino later is
 *   a one-file change ?" no call site modifications needed.
 *
 * PII REDACTION:
 *   Phone numbers (10-digit Indian mobile) +' "******0001" (last 4 shown)
 *   Email addresses +' "j***@example.com" (first char + domain)
 *   Tokens/secrets (strings >20 chars matching key names) +' "[REDACTED]"
 *   Bearer tokens +' "Bearer [REDACTED]"
 *
 * USAGE:
 *   import { logger } from '@/lib/logging/logger';
 *   logger.info('customer created', { customerId: '123', phone: '9441500001' });
 *   // +' { level: 'info', msg: 'customer created', customerId: '123', phone: '******0001', ts: '...' }
 *
 *   logger.error('webhook failed', { orderId: '456', err: error.message });
 *   // +' { level: 'error', msg: 'webhook failed', orderId: '456', err: '...', ts: '...' }
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_PRIORITY: Record<LogLevel, number> = {
    debug: 10,
    info: 20,
    warn: 30,
    error: 40,
};

// Minimum level to log (configurable via env)
const MIN_LEVEL: LogLevel = (process.env.LOG_LEVEL as LogLevel) || 'info';

// Fields that contain PII ?" values will be redacted
const PII_FIELD_PATTERNS = [
    /^phone$/i,
    /^phone_number$/i,
    /^customer_phone$/i,
    /^mobile$/i,
    /^email$/i,
    /^email_address$/i,
    /^token$/i,
    /^password$/i,
    /^secret$/i,
    /^api_key$/i,
    /^authorization$/i,
];

// Patterns to detect PII in string VALUES (even if field name doesn't match)
const PII_VALUE_PATTERNS = [
    // Indian phone: +91 XXXXXXXXXX or 0XXXXXXXXXX or 10-digit starting with 6-9
    { pattern: /(\+91[\s-]?)?([6-9]\d{4})\s?\d{5}/g, replacement: '$1$2*****' },
    // Email
    { pattern: /([a-zA-Z0-9._%+-])[a-zA-Z0-9._%+-]*@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, replacement: '$1***@$2' },
    // Bearer token
    { pattern: /Bearer\s+[A-Za-z0-9._-]+/g, replacement: 'Bearer [REDACTED]' },
];

function redactValue(value: any): any {
    if (value === null || value === undefined) return value;

    // String: apply value-level PII patterns
    if (typeof value === 'string') {
        let redacted = value;
        for (const { pattern, replacement } of PII_VALUE_PATTERNS) {
            redacted = redacted.replace(pattern, replacement);
        }
        // If the string looks like a secret (>20 chars, not a normal sentence)
        if (redacted.length > 20 && /^[A-Za-z0-9+/=_-]+$/.test(redacted) && !redacted.includes(' ')) {
            return '[REDACTED]';
        }
        return redacted;
    }

    // Object: recurse into fields
    if (typeof value === 'object' && !Array.isArray(value)) {
        const redacted: Record<string, any> = {};
        for (const [key, val] of Object.entries(value)) {
            if (PII_FIELD_PATTERNS.some(p => p.test(key))) {
                redacted[key] = maskPII(key, val);
            } else {
                redacted[key] = redactValue(val);
            }
        }
        return redacted;
    }

    // Array: recurse into elements
    if (Array.isArray(value)) {
        return value.map(redactValue);
    }

    return value;
}

function maskPII(fieldName: string, value: any): any {
    if (value === null || value === undefined) return value;
    const s = String(value);

    if (/phone|mobile/i.test(fieldName)) {
        // Show last 4 digits: "9441500001" +' "******0001"
        if (s.length >= 4) return '******' + s.slice(-4);
        return '[REDACTED]';
    }

    if (/email/i.test(fieldName)) {
        // "john@example.com" +' "j***@example.com"
        const atIdx = s.indexOf('@');
        if (atIdx > 0) return s[0] + '***' + s.slice(atIdx);
        return '[REDACTED]';
    }

    // Tokens, passwords, secrets
    return '[REDACTED]';
}

function shouldLog(level: LogLevel): boolean {
    return LEVEL_PRIORITY[level] >= LEVEL_PRIORITY[MIN_LEVEL];
}

function formatLog(level: LogLevel, msg: string, meta?: Record<string, any>): string {
    const entry: Record<string, any> = {
        level,
        msg,
        ts: new Date().toISOString(),
    };

    if (meta) {
        const redactedMeta = redactValue(meta);
        for (const [key, val] of Object.entries(redactedMeta)) {
            entry[key] = val;
        }
    }

    return JSON.stringify(entry);
}

export const logger = {
    debug(msg: string, meta?: Record<string, any>) {
        if (!shouldLog('debug')) return;
        console.debug(formatLog('debug', msg, meta));
    },

    info(msg: string, meta?: Record<string, any>) {
        if (!shouldLog('info')) return;
        // eslint-disable-next-line no-restricted-syntax
        console.log(formatLog('info', msg, meta));
    },

    warn(msg: string, meta?: Record<string, any>) {
        if (!shouldLog('warn')) return;
        console.warn(formatLog('warn', msg, meta));
    },

    error(msg: string, meta?: Record<string, any>) {
        if (!shouldLog('error')) return;
        console.error(formatLog('error', msg, meta));
    },

    /**
     * Create a child logger with a fixed correlation ID.
     * All logs from this logger include the requestId for tracing.
     *
     *   const log = logger.withRequestId('req-123');
     *   log.info('processing order', { orderId: '456' });
     */
    withRequestId(requestId: string) {
        return {
            debug(msg: string, meta?: Record<string, any>) {
                if (shouldLog('debug')) {
                    console.debug(formatLog('debug', msg, { ...meta, requestId }));
                }
            },
            info(msg: string, meta?: Record<string, any>) {
                if (shouldLog('info')) {
                    // eslint-disable-next-line no-restricted-syntax
                    console.log(formatLog('info', msg, { ...meta, requestId }));
                }
            },
            warn(msg: string, meta?: Record<string, any>) {
                if (shouldLog('warn')) {
                    console.warn(formatLog('warn', msg, { ...meta, requestId }));
                }
            },
            error(msg: string, meta?: Record<string, any>) {
                if (shouldLog('error')) {
                    console.error(formatLog('error', msg, { ...meta, requestId }));
                }
            },
            withRequestId: logger.withRequestId,
        };
    },
};
