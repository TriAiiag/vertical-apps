import { useCallback } from 'react';
import { secureGet, TOKEN_KEY } from '../lib/secure-storage';
import { fetchWithRetry } from '../lib/fetchWithRetry';

// 🔐 SECURITY FIX (F-1 + N-3 + M-2 seam, audits 2026-08-25 / 2026-09-02)
//
// Auto-attaches `Authorization: Bearer <jwt>` from the ENCRYPTED VAULT to
// every gateway fetch. Pairs with:
//   1. the requireRole bearer fallback in
//      apps/os-gateway/src/lib/security/route-guards.ts (the N-3 fix), and
//   2. the M-2 encrypted-storage migration (secure-storage.ts) — the token
//      no longer lives in localStorage, so this hook MUST read the vault.
//
// HISTORY: the original GoLiveScreen.tsx called endpoint `/api/farm/upload-clip`
// with no Authorization header → guaranteed 401 (route requires requireFarmerSession).
// The first attempt at this fix (commit ec9b75d) imported this hook but the file
// was never actually committed (the prior commit 5fdc415 was empty) → native
// build broke with TS2307 "Cannot find module". This is the real file.
//
// M-2 SEAM NOTE (Phase-6 audit): the Phase-6 bundle's M-2 App.tsx wipes
// localStorage after migrating the token into the vault. Any consumer still
// reading localStorage would 401 forever. This hook is vault-based; the
// corrected bundle also patches useArbiterClient.ts and useProduceListing.ts
// the same way. Apply all four files together.
//
// TRANSPORT CONTRACT:
//   - Native app authenticates via Supabase OTP → JWT stored in
//     capacitor-secure-storage-plugin (Android Keystore / iOS Keychain).
//   - Gateway routes guarded by requireFarmerSession / requireCustomerSession /
//     requireRole now accept Bearer tokens (N-3 fix). Routes guarded by
//     requireUserSession have always accepted Bearer.
//
// USAGE:
//   const authFetch = useAuthenticatedFetch();
//   const res = await authFetch(`${GATEWAY}/api/farm/upload-clip`, {
//       method: 'POST',
//       headers: { 'Content-Type': 'application/json' },
//       body: JSON.stringify(payload),
//   });

export function useAuthenticatedFetch() {
    return useCallback(async (input: RequestInfo | URL, init: RequestInit = {}) => {
        const token = await secureGet(TOKEN_KEY);
        const headers = new Headers(init.headers);
        if (token && !headers.has('Authorization')) {
            headers.set('Authorization', `Bearer ${token}`);
        }
        return fetchWithRetry(input.toString(), { ...init, headers });
    }, []);
}

export default useAuthenticatedFetch;
