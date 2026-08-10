// middleware.ts — Next.js edge middleware entry point.
// The actual logic lives in proxy.ts to keep it testable independently.
// This file MUST be named middleware.ts for Next.js to auto-load it.
export { middleware as default, config } from './proxy';
