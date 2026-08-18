/**
 * Jest Global Test Setup
 *
 * This file does three things:
 * 1. Polyfills Web Crypto API so HMAC signing tests work in Node.js (same as Edge runtime)
 * 2. Polyfills TextEncoder/TextDecoder for encoding operations
 * 3. Injects NOTARY_HMAC_SECRET into process.env so digital-notary.ts strict
 *    requirement is satisfied without loading production secrets.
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

// Satisfy digital-notary.ts requirement that NOTARY_HMAC_SECRET is set
process.env.NOTARY_HMAC_SECRET = 'test-secret';
