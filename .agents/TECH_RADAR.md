# Jayeon OS — Technology Radar

> **Purpose:** Before hand-rolling ANY custom code, check this list. If a library is APPROVED, use it. If PROHIBITED, never use it. If TRIAL, proceed with caution and document in an ADR.
>
> **Maintained by:** CTO (AI) + Human Code Owner
>
> **Rule:** AI agents MUST check this file before writing any utility, helper, or infrastructure code. If a category exists here, use the APPROVED option. If you need to hand-roll, write an ADR explaining why.

| Category | APPROVED | TRIAL | PROHIBITED | Why |
|---|---|---|---|---|
| **Crypto — hashing** | `crypto.subtle` (browser/edge), `node:crypto` (server) | | `Math.random()` for IDs | Math.random is not crypto-safe |
| **Crypto — signing** | `@noble/ed25519`, `jose` (JWT) | | Custom HMAC with client-provided secret | Forgeable (see digital-notary.ts vulnerability) |
| **Crypto — encryption** | `crypto.subtle.encrypt` (AES-GCM), `node:crypto` | `intelligence-vault.ts` (current, works but Node-only) | AES-CBC (no auth tag) | Padding oracle attacks |
| **Auth — session** | Auth.js v5 + Supabase adapter | Supabase Auth (current, works) | Custom HMAC admin cookie | No per-user identity, no revocation, no audit trail |
| **Auth — OTP** | Supabase Auth phone OTP (anon key) | | Supabase Auth phone OTP (service-role key) | Bypasses rate limits |
| **Geospatial — point-in-polygon** | PostGIS `ST_Contains` / `ST_Covers` (server), `@turf/boolean-point-in-polygon` (client) | `fence-walker.ts` (current, works for simple polygons) | Custom Ray-casting without input validation | Misses holes, self-intersections, degenerate inputs |
| **Geospatial — GPS capture** | `@capacitor/geolocation` with `enableHighAccuracy: true` | `navigator.geolocation` (current, browser API) | `getCurrentPosition()` with no options | Returns cell-tower triangulation (500m error) |
| **Geospatial — distance** | Haversine formula or PostGIS `ST_Distance` | | Axis-aligned lat/lng diff | 3% error at Anantapur latitude, worse at higher latitudes |
| **Payments — checkout** | Razorpay Standard Checkout + webhooks | | Custom payment flow | PCI-DSS audit burden |
| **Payments — escrow** | Razorpay Route (nodal accounts, `transfers.create` with `on_hold`) | | `wallet_ledgers` table as "escrow" | Not real escrow — money in merchant account, no legal protection, RBI non-compliant |
| **Payments — signature verify** | `crypto.timingSafeEqual` + HMAC-SHA256 (current — correct) | | `!==` string compare | Timing attack vulnerable |
| **Offline — structured sync** | WatermelonDB, PowerSync | `vault-sync-engine.ts` (current, works <100 farmers) | Custom sync without conflict resolution | Data loss at scale |
| **Offline — web caching** | Workbox (service worker) | | No service worker | Customer app dies on network blip |
| **AI — LLM SDK** | `@google/genai` (new unified SDK) | `@google/generative-ai` (current, deprecated) | Raw fetch to Gemini API | Old SDK won't get Gemini 2.5 features |
| **AI — embeddings** | Gemini `text-embedding-004` (768-D, current adaptive layer) | OpenAI `text-embedding-3-small` | Hardcoded `gemini-embedding-001` (3072-D) | Dimension mismatch bug |
| **AI — vector search** | pgvector + HNSW index + BM25 RRF hybrid | pgvector + IVFFLAT (current) | Pure semantic search (no keyword recall) | Exact term matching fails |
| **Rate limiting** | Upstash Ratelimit (edge-compatible, per-endpoint) | Supabase RPC + in-memory fallback (current) | In-memory Map only | Resets per serverless instance |
| **Cart management** | Server-side `cart` table + `/api/cart` CRUD | Zustand (UI state only, not cart contents) | 3 separate cart systems | Carts never sync across devices |
| **Video storage** | Cloudflare R2 ($0 bandwidth) or Cloudflare Stream ($5/mo) | Supabase Storage (photos only, <1GB) | YouTube (unbranded, no control) |
| **Real-time** | Supabase Realtime (Postgres changes) | Socket.io | Polling | Battery drain, latency |
| **Date math** | `date-fns`, `Intl.DateTimeFormat` | | Custom date parsing | Timezone bugs, edge cases |
| **UUID** | `crypto.randomUUID()` | | `Math.random().toString(36)` | Not crypto-safe, collisions |
| **URL parsing** | `URL` API (built-in) | | Regex on URL strings | Edge cases, encoding bugs |
| **HTML sanitization** | `DOMPurify` | | Regex stripping | XSS bypass techniques |
| **CSV/JSON parsing** | `JSON.parse` (built-in), `papaparse` (CSV) | | Custom parser | Edge cases (nested quotes, unicode) |
| **CSRF** | Auth.js signed double-submit | `csrf.ts` (current, bare UUID) | No CSRF | Session-fixation CSRF |
| **Logging** | Structured logger (pino, winston) | `console.log/warn/error` (current) | No logging | 557 console.logs in production — PII leak risk |
| **Image processing** | `sharp` (server), Canvas API (client) | `compressImage` (current, works with fix) | No compression | Bandwidth waste on rural 2G |
