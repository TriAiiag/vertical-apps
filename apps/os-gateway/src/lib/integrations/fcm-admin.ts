/**
 * JAYEON OS — Firebase Admin (FCM server SDK) integration.
 *
 * M-5 (issue #51), R1 discipline: credentials live ONLY in the
 * FIREBASE_SERVICE_ACCOUNT_JSON env var (P9 — stdin/env only, never in
 * code, never a committed firebase-admin.json file).
 *
 * Fail-soft contract (T5 semantics): when FCM is not configured the
 * notification sender must still run — WhatsApp is the bedrock channel and
 * must never be gated on FCM availability. `isFcmConfigured()` lets callers
 * skip the FCM leg entirely; the getter below never throws.
 */

import admin from 'firebase-admin';

/** Parsed service-account shape Firebase Admin requires. */
interface ServiceAccount {
    projectId: string;
    clientEmail: string;
    privateKey: string;
}

let app: admin.app.App | null = null;
let initError: string | null = null;

/**
 * Reads FIREBASE_SERVICE_ACCOUNT_JSON and initializes the Admin SDK.
 * Returns null when unset or unparsable — never throws (fail-soft).
 */
export function getFcmAdmin(): admin.app.App | null {
    if (app) return app;
    if (initError) return null; // cache the miss — no retry storm per send

    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!raw) {
        initError = 'FIREBASE_SERVICE_ACCOUNT_JSON not set';
        return null;
    }

    try {
        const creds: ServiceAccount = JSON.parse(raw);
        if (!creds.projectId || !creds.clientEmail || !creds.privateKey) {
            throw new Error('service account missing projectId/clientEmail/privateKey');
        }
        app = admin.initializeApp({
            credential: admin.credential.cert(creds),
        });
        return app;
    } catch (e) {
        initError = `FIREBASE_SERVICE_ACCOUNT_JSON invalid: ${(e as Error).message}`;
        console.warn(`[FCM] Admin init skipped — ${initError}. WhatsApp bedrock unaffected.`);
        return null;
    }
}

/** True when the Admin SDK is usable; false = FCM leg silently skipped. */
export function isFcmConfigured(): boolean {
    return getFcmAdmin() !== null;
}

/** Test-only: clear the cached init so a later call re-reads env. */
export function resetFcmAdminForTests(): void {
    if (app) {
        void app.delete();
    }
    app = null;
    initError = null;
}
