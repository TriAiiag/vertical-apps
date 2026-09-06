// ====================================================================
// 🔐 SECURITY FIX (P0-M2): Encrypted Storage for Auth Tokens
// CORRECTED by Phase-6 audit.
//
// File: apps/JayeoneOS-Native/src/lib/secure-storage.ts
//
// ⚠️ CORRECTIONS vs the submitted bundle (2026-09-02 audit):
//   1. The bundle imports `@capacitor-community/encrypted-storage` —
//      THIS PACKAGE DOES NOT EXIST on npm (registry returns 404;
//      `npm install` fails; empirically verified). The entire M-2 fix
//      was built on a phantom dependency.
//   2. Corrected to use `capacitor-secure-storage-plugin` (v0.13.0, real,
//      widely used). Its API shape matches what the bundle already
//      coded — set({key, value}) / get({key}) → { value } — except:
//      `get` THROWS when the key is absent, which this wrapper already
//      handles by returning null (convenient coincidence: the bundle's
//      try/catch design is exactly right for the real plugin).
//   3. Platform truth: on iOS this uses Keychain; on Android it uses
//      EncryptedSharedPreferences (Android Keystore, AES-GCM). On WEB
//      the real plugin falls back to localStorage (PLAINTEXT) — the
//      bundle's comment claiming "Web fallback: IndexedDB-backed
//      encryption" is FALSE. JayeoneOS-Native targets Android via
//      Capacitor, so the security property holds on the shipped
//      platform; do not rely on the web preview for secrets.
//
// Install (corrected):
//   cd apps/JayeoneOS-Native
//   npm install capacitor-secure-storage-plugin
//   npx cap sync
// ====================================================================

import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin';

/**
 * Canonical storage keys used across the app.
 * Centralized here so we never typo a key and accidentally strand a
 * value in the vault forever.
 */
export const TOKEN_KEY = 'jayeone_access_token';
export const FARMER_ID_KEY = 'jayeone_farmer_id';
export const REFRESH_TOKEN_KEY = 'jayeone_refresh_token';
export const SESSION_EXPIRES_AT_KEY = 'jayeone_session_expires_at';

/**
 * Store a value in encrypted native storage.
 */
export async function secureSet(key: string, value: string): Promise<void> {
    await SecureStoragePlugin.set({ key, value });
}

/**
 * Read a value from encrypted native storage.
 * Returns null if the key is absent (mirrors localStorage.getItem).
 * NOTE: capacitor-secure-storage-plugin.get() THROWS on a missing key —
 * the catch below is the intended handling, not an error path.
 */
export async function secureGet(key: string): Promise<string | null> {
    try {
        const { value } = await SecureStoragePlugin.get({ key });
        return value ?? null;
    } catch (err) {
        // 🔐 SECURITY FIX (P0-M2): On any vault error (incl. key-absent),
        // treat as no-session rather than falling back to localStorage.
        // Returning null forces the user through the AuthScreen, which is
        // the safe state. (Do NOT log the error payload on the key-absent
        // case — it fires on every cold boot for logged-out users.)
        const msg = String((err as Error)?.message ?? err);
        if (!/does not exist|not found|no item/i.test(msg)) {
            console.error(`[secure-storage] read failed for key '${key}':`, err);
        }
        return null;
    }
}

/**
 * Remove a value from encrypted native storage.
 * Idempotent — no error if the key is absent.
 */
export async function secureRemove(key: string): Promise<void> {
    try {
        await SecureStoragePlugin.remove({ key });
    } catch (err) {
        const msg = String((err as Error)?.message ?? err);
        if (!/does not exist|not found|no item/i.test(msg)) {
            console.error(`[secure-storage] remove failed for key '${key}':`, err);
        }
    }
}

/**
 * Atomically clear ALL Jayeon app secrets (logout flow).
 * Removes each known key individually so we don't nuke unrelated
 * secure-storage entries from sibling Capacitor plugins.
 */
export async function secureClearAll(): Promise<void> {
    await Promise.all([
        secureRemove(TOKEN_KEY),
        secureRemove(FARMER_ID_KEY),
        secureRemove(REFRESH_TOKEN_KEY),
        secureRemove(SESSION_EXPIRES_AT_KEY),
    ]);
}

/**
 * 🔐 SECURITY FIX (P0-M2): One-time migration helper.
 * On first launch after the upgrade, move any existing localStorage
 * values into encrypted storage and then erase them from localStorage.
 * Called once from App.tsx on mount.
 *
 * ⚠️ AUDIT WARNING (the seam the bundle missed): after this migration
 * wipes localStorage, EVERY consumer that still reads
 * `localStorage.getItem('jayeone_access_token')` will find null and
 * 401 on all authenticated calls. On branch 96faf9b those consumers are:
 *     src/hooks/useArbiterClient.ts:65,114
 *     src/hooks/useProduceListing.ts:58
 *     src/hooks/useAuthenticatedFetch.ts   (file still missing on branch)
 * The corrected bundle ships updated versions of all three hooks —
 * apply them TOGETHER with this file, or the app bricks.
 */
export async function migrateLegacyLocalStorage(): Promise<void> {
    try {
        const legacyToken = localStorage.getItem(TOKEN_KEY);
        const legacyFarmerId = localStorage.getItem(FARMER_ID_KEY);

        if (legacyToken && !(await secureGet(TOKEN_KEY))) {
            await secureSet(TOKEN_KEY, legacyToken);
        }
        if (legacyFarmerId && !(await secureGet(FARMER_ID_KEY))) {
            await secureSet(FARMER_ID_KEY, legacyFarmerId);
        }

        // Always wipe localStorage copies — even if we didn't migrate
        // them (because the vault already had a value), the plaintext
        // copy must not survive.
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(FARMER_ID_KEY);
    } catch (err) {
        console.error('[secure-storage] legacy migration failed:', err);
        // Non-fatal — AuthScreen will re-prompt on next launch.
    }
}
