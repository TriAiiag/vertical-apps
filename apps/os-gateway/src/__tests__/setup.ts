/**
 * Jest Global Test Setup
 *
 * This file does four things:
 * 1. Polyfills Web Crypto API so HMAC signing tests work in Node.js (same as Edge runtime)
 * 2. Polyfills TextEncoder/TextDecoder for encoding operations
 * 3. Injects NOTARY_HMAC_SECRET into process.env so digital-notary.ts strict
 *    requirement is satisfied without loading production secrets.
 * 4. Installs an inert WebSocket stub on Node < 22 so supabase-js can construct
 *
 * ⚠️  DO NOT remove the NOTARY_HMAC_SECRET line — it is required by digital-notary.ts
 *    which throws (intentionally) if the secret is missing. Removing it will break
 *    all notary property tests.
 */
import { webcrypto } from 'crypto';
Object.defineProperty(globalThis, 'crypto', {
  value: webcrypto,
  configurable: true,
  writable: true
});

import { TextEncoder as NodeTextEncoder, TextDecoder as NodeTextDecoder } from 'util';
if (typeof globalThis.TextEncoder === 'undefined') {
  Object.defineProperty(globalThis, 'TextEncoder', { value: NodeTextEncoder, configurable: true, writable: true });
}
if (typeof globalThis.TextDecoder === 'undefined') {
  Object.defineProperty(globalThis, 'TextDecoder', { value: NodeTextDecoder, configurable: true, writable: true });
}

if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: any) => store.has(k) ? store.get(k) : null,
      setItem: (k: any, v: any) => store.set(k, String(v)),
      removeItem: (k: any) => store.delete(k),
      clear: () => store.clear()
    },
    configurable: true, writable: true
  });
}

// Suppress noisy console.warn/error in tests unless DEBUG is set
if (!process.env.DEBUG) {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
}

// ─── Inert WebSocket stub for CI's Node 20 runners ─────────────────────────
//
// @supabase/realtime-js ≥ 2.x throws at CONSTRUCTION time (new RealtimeClient
// inside createClient) when it detects Node < 22 and no WebSocket global — it
// no longer auto-requires the `ws` package, even when `ws` is installed. CI
// pins Node 20 (.github/workflows/ci.yml), so getSupabaseServerAdmin() throws
// before the MSW interceptor is ever reached, failing S1a/S1b/S3b/S5b.
// Dev machines on Node ≥ 22 have native WebSocket and never see this.
//
// No test subscribes to a realtime channel (MSW intercepts REST only), so the
// stub is never connected — only constructed. Reproduce the CI condition
// locally on Node ≥ 22 with:
//   node --no-experimental-websocket ../../node_modules/.bin/jest <path>
if (typeof (globalThis as any).WebSocket === 'undefined') {
  class StubWebSocket {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSING = 2;
    static readonly CLOSED = 3;
    readonly readyState = 0;
    readonly url: string;
    onopen: ((...args: unknown[]) => unknown) | null = null;
    onmessage: ((...args: unknown[]) => unknown) | null = null;
    onclose: ((...args: unknown[]) => unknown) | null = null;
    onerror: ((...args: unknown[]) => unknown) | null = null;
    constructor(url?: string) { this.url = url ?? ''; }
    close(): void { /* inert — never connected in tests */ }
    send(_data: string): void { /* inert */ }
    addEventListener(_type: string, _listener: unknown): void { /* inert */ }
    removeEventListener(_type: string, _listener: unknown): void { /* inert */ }
  }
  Object.defineProperty(globalThis, 'WebSocket', {
    value: StubWebSocket,
    configurable: true,
    writable: true,
  });
}

// Satisfy digital-notary.ts requirement that NOTARY_HMAC_SECRET is set
process.env.NOTARY_HMAC_SECRET = 'test-secret';
