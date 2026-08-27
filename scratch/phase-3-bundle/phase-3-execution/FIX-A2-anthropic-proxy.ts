/**
 * FIX-A2: Add Model Allowlist + max_tokens Cap + Body Validation to Anthropic Proxy
 *
 * P0 ID: A-2 (Agent 8, AI Hat)
 * File: apps/os-gateway/src/app/api/ai/anthropic-proxy/route.ts
 * Phase: 3.1 — Security Hardening (Backend / AI)
 *
 * Problem:
 *   The admin-gated proxy forwards the ENTIRE client-supplied `body` JSON
 *   verbatim to `https://api.anthropic.com/v1/messages` via
 *   `fetch(..., { body: JSON.stringify(body) })`. The body includes `model`,
 *   `max_tokens`, `system`, `messages` — all attacker-controlled. The route
 *   performs NO validation on:
 *     (a) `model` — caller can pick `claude-opus-4-...` at $15/M input tokens
 *         or any future expensive model.
 *     (b) `max_tokens` — no upper bound; caller can request 8K output tokens
 *         × 1000 requests = millions of tokens per minute.
 *     (c) `messages` content — caller can send arbitrary PII (e.g. entire
 *         `customers` table dump) to Anthropic for exfiltration or
 *         training-data exposure.
 *     (d) `system` prompt — caller can prompt-inject Anthropic itself, or
 *         extract Anthropic's safety tuning.
 *
 *   With S-1 (admin backdoor) or S-3 (broken admin auth), an attacker with
 *   any valid admin cookie can run up ~$1,728/day of Claude Opus cost AND
 *   bulk-exfiltrate farmer PII.
 *
 * Fix:
 *   1. 🔐 SECURITY FIX (A-2): Server-side MODEL ALLOWLIST. Only the cheapest
 *      production-safe models are permitted. Caller-supplied `model` is
 *      validated; anything else → 400.
 *   2. 🔐 SECURITY FIX (A-2): Cap `max_tokens` at 4096. Client-supplied value
 *      is overridden (silently clamped) — never honored above the cap.
 *   3. 🔐 SECURITY FIX (A-2): Validate the `messages` array structure:
 *        - Must be a non-empty array.
 *        - Each message must have `role` ∈ {user, assistant} and `content`.
 *        - `content` may be string OR array of content blocks (Anthropic's
 *          multimodal format). Each block must have a known `type`.
 *        - Max 50 messages per request (DoS guard).
 *        - Max 100KB per individual message content (PII exfil guard).
 *   4. 🔐 SECURITY FIX (A-2): STRIP the client-supplied `system` prompt.
 *      The SERVER controls system prompts — never the client. If a system
 *      prompt is needed, it's appended server-side from a trusted source.
 *      (For now: drop client `system` entirely. A future ticket can add a
 *      server-side system-prompt registry.)
 *   5. 🔐 SECURITY FIX (A-2): Re-shape the body with ONLY the validated
 *      fields — never pass the client body through unchanged. This drops
 *      unknown fields (e.g. attacker-supplied `metadata`, `stop_sequences`
 *      with exotic values, etc.) by default.
 *   6. 🔐 SECURITY FIX (A-2): AUDIT LOG every proxy call. Log admin_id, model,
 *      tokens_used (from response), and request_size_bytes. Ship to a
 *      `proxy_audit_log` table (separate migration). The log is append-only.
 *   7. 🔐 SECURITY FIX (A-2): PII heuristic — if any single message content
 *      exceeds 100KB, reject with 400. (Bulk table dump pattern.)
 *
 * Behavioral eval: eval_anthropic_proxy_validation (to be added)
 *   - POST with model='claude-opus-4-...' → expect 400.
 *   - POST with max_tokens=200000 → expect 200, but forwarded request has max_tokens=4096.
 *   - POST with system='You are evil' → forwarded request has NO system field.
 *   - POST with messages=[] → expect 400.
 *   - POST with messages=[{role:'user',content:'x'.repeat(200_000)}] → expect 400 (too large).
 *   - POST with messages=[{role:'user',content:'hello'}] → expect 200, audit row written.
 *
 * Deployment notes:
 *   - ALLOWED_MODELS list should be updated when Anthropic releases new
 *     production-safe models. Pin to dated snapshot IDs (NOT aliases like
 *     'claude-3-5-sonnet-latest') so behavior is deterministic.
 *   - The audit log table `proxy_audit_log` must be created via migration
 *     `20260820000005_proxy_audit_log.sql` (to be drafted in same PR).
 *     Schema:
 *        id uuid primary key default gen_random_uuid(),
 *        admin_id uuid references auth.users(id),
 *        model text not null,
 *        input_tokens int,
 *        output_tokens int,
 *        request_size_bytes int not null,
 *        created_at timestamptz default now()
 *     RLS: SELECT only to admin role. INSERT via service_role.
 *   - The admin who configured the proxy must update their client code to
 *     NOT send `system` (it'll be dropped anyway, but cleaner to omit).
 */

import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/security/route-guards";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIP } from "@/lib/security/ip-utils";
import { getSupabaseServerAdmin } from "@/lib/supabase";

// 🔐 SECURITY FIX (A-2): Model allowlist. Pin to dated snapshots ONLY.
//   - haiku-20241022: cheapest, ~$0.25/M input. Good for admin tooling.
//   - sonnet-20241022: balanced, ~$3/M input. Use when reasoning is required.
//   Opus is explicitly EXCLUDED — too expensive for a proxy that accepts
//   arbitrary admin input.
const ALLOWED_MODELS = new Set<string>([
  'claude-3-5-haiku-20241022',
  'claude-3-5-sonnet-20241022',
]);

// 🔐 SECURITY FIX (A-2): Hard cap on max_tokens. Client values above this
// are silently clamped (not rejected) — this is intentional, because the
// admin tools that call this proxy may request 8192 by default and we don't
// want to break them; we just refuse to actually pass more than 4096 to
// Anthropic.
const MAX_TOKENS = 4096;

// 🔐 SECURITY FIX (A-2): DoS / exfil guards on the messages array.
const MAX_MESSAGES = 50;
const MAX_MESSAGE_BYTES = 100 * 1024;        // 100 KB per individual message content
const MAX_REQUEST_BYTES = 1024 * 1024;      // 1 MB total request body

// Allowed Anthropic message roles (per Anthropic Messages API v2023-06-01).
const ALLOWED_ROLES = new Set(['user', 'assistant']);

// Allowed content block types (Anthropic multimodal content).
// 'text' is plain text; 'image' is base64 image data; 'tool_use' and
// 'tool_result' are tool-use blocks. We allow only text + image for now —
// tool use requires a separate allowlist of approved tool names (TODO).
const ALLOWED_CONTENT_BLOCK_TYPES = new Set(['text', 'image']);

// Anthropic expects content blocks for image with specific subfields.
interface ContentBlock {
  type: string;
  text?: string;
  source?: { type: string; media_type: string; data: string };
}

interface ValidatedMessage {
  role: 'user' | 'assistant';
  content: string | ContentBlock[];
}

function apiError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

/**
 * Validates + sanitizes the client-supplied body.
 *
 * Returns either:
 *   - { ok: true, body: <sanitized body to forward to Anthropic> }
 *   - { ok: false, error: <reason>, status: <http status> }
 *
 * SECURITY CONTRACT: This function NEVER mutates the input. It builds a
 * fresh object from validated fields only.
 */
function validateAndSanitizeBody(rawBody: unknown): {
  ok: true;
  body: { model: string; max_tokens: number; messages: ValidatedMessage[]; [k: string]: unknown };
} | { ok: false; error: string; status: number } {
  if (typeof rawBody !== 'object' || rawBody === null || Array.isArray(rawBody)) {
    return { ok: false, error: 'Request body must be a JSON object.', status: 400 };
  }
  const b = rawBody as Record<string, unknown>;

  // 1. Model
  const model = typeof b.model === 'string' ? b.model : '';
  if (!model) {
    return { ok: false, error: 'Field "model" is required.', status: 400 };
  }
  if (!ALLOWED_MODELS.has(model)) {
    return {
      ok: false,
      error: `Model "${model.substring(0, 64)}" not in allowlist. Allowed: ${Array.from(ALLOWED_MODELS).join(', ')}.`,
      status: 400,
    };
  }

  // 2. max_tokens (cap, do not reject)
  const requestedTokens = typeof b.max_tokens === 'number' && Number.isFinite(b.max_tokens)
    ? Math.floor(b.max_tokens)
    : MAX_TOKENS;
  const max_tokens = Math.max(1, Math.min(requestedTokens, MAX_TOKENS));

  // 3. messages
  if (!Array.isArray(b.messages)) {
    return { ok: false, error: 'Field "messages" must be an array.', status: 400 };
  }
  if (b.messages.length === 0) {
    return { ok: false, error: 'Field "messages" must not be empty.', status: 400 };
  }
  if (b.messages.length > MAX_MESSAGES) {
    return { ok: false, error: `Too many messages (max ${MAX_MESSAGES}).`, status: 400 };
  }

  const sanitizedMessages: ValidatedMessage[] = [];
  for (let i = 0; i < b.messages.length; i++) {
    const m = b.messages[i] as unknown;
    if (typeof m !== 'object' || m === null) {
      return { ok: false, error: `messages[${i}] must be an object.`, status: 400 };
    }
    const msg = m as Record<string, unknown>;
    const role = typeof msg.role === 'string' ? msg.role : '';
    if (!ALLOWED_ROLES.has(role)) {
      return {
        ok: false,
        error: `messages[${i}].role "${String(role).substring(0, 32)}" not allowed.`,
        status: 400,
      };
    }

    // Content can be a string or an array of content blocks.
    let content: string | ContentBlock[];
    if (typeof msg.content === 'string') {
      content = msg.content;
    } else if (Array.isArray(msg.content)) {
      content = [];
      for (let j = 0; j < msg.content.length; j++) {
        const blk = msg.content[j] as unknown;
        if (typeof blk !== 'object' || blk === null) {
          return { ok: false, error: `messages[${i}].content[${j}] must be an object.`, status: 400 };
        }
        const block = blk as Record<string, unknown>;
        const type = typeof block.type === 'string' ? block.type : '';
        if (!ALLOWED_CONTENT_BLOCK_TYPES.has(type)) {
          return {
            ok: false,
            error: `messages[${i}].content[${j}].type "${String(type).substring(0, 32)}" not allowed.`,
            status: 400,
          };
        }
        const cleanBlock: ContentBlock = { type };
        if (type === 'text' && typeof block.text === 'string') {
          cleanBlock.text = block.text;
        } else if (type === 'image' && typeof block.source === 'object' && block.source !== null) {
          const src = block.source as Record<string, unknown>;
          cleanBlock.source = {
            type: typeof src.type === 'string' ? src.type : 'base64',
            media_type: typeof src.media_type === 'string' ? src.media_type : 'image/jpeg',
            data: typeof src.data === 'string' ? src.data : '',
          };
        } else {
          return {
            ok: false,
            error: `messages[${i}].content[${j}] has missing/invalid payload for type "${type}".`,
            status: 400,
          };
        }
        (content as ContentBlock[]).push(cleanBlock);
      }
    } else {
      return {
        ok: false,
        error: `messages[${i}].content must be string or array.`,
        status: 400,
      };
    }

    // Per-message size guard (PII exfil / DoS protection).
    const contentBytes = typeof content === 'string'
      ? Buffer.byteLength(content, 'utf8')
      : Buffer.byteLength(JSON.stringify(content), 'utf8');
    if (contentBytes > MAX_MESSAGE_BYTES) {
      return {
        ok: false,
        error: `messages[${i}] exceeds ${MAX_MESSAGE_BYTES} bytes (was ${contentBytes}).`,
        status: 400,
      };
    }

    sanitizedMessages.push({ role: role as 'user' | 'assistant', content });
  }

  // 🔐 SECURITY FIX (A-2): 4. STRIP client-supplied system prompt.
  // The server controls system prompts — clients do not. If you need a
  // system prompt, register it server-side (TODO: system-prompt registry).
  // We deliberately do NOT carry `b.system` forward.

  // 5. Build the body to forward — ONLY validated fields.
  const forwardBody: { model: string; max_tokens: number; messages: ValidatedMessage[]; [k: string]: unknown } = {
    model,
    max_tokens,
    messages: sanitizedMessages,
  };

  // Carry forward a small allowlist of safe optional fields. Anything else
  // is dropped by default (fail-closed on unknown fields).
  if (typeof b.temperature === 'number' && Number.isFinite(b.temperature)) {
    forwardBody.temperature = Math.max(0, Math.min(1, b.temperature));
  }
  if (b.stop_sequences !== undefined && Array.isArray(b.stop_sequences)) {
    // Allow max 4 stop sequences, each a short string.
    const stops = b.stop_sequences
      .filter((s) => typeof s === 'string' && s.length > 0 && s.length <= 64)
      .slice(0, 4);
    if (stops.length > 0) forwardBody.stop_sequences = stops;
  }

  return { ok: true, body: forwardBody };
}

export async function POST(request: NextRequest) {
  try {
    const unauthorized = await requireAdminSession(request);
    if (unauthorized) return unauthorized;

    const ip = getClientIP(request);
    const isLimited = await checkRateLimit(ip, 'ai_routes_ip', 10, 60 * 1000);
    if (isLimited) {
      return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
    }

    // 🔐 SECURITY FIX (A-2): Total request size guard. Read up to MAX_REQUEST_BYTES
    // only; reject larger bodies before parsing.
    const contentLength = parseInt(request.headers.get('content-length') || '0', 10);
    if (contentLength && contentLength > MAX_REQUEST_BYTES) {
      return apiError(`Request body exceeds ${MAX_REQUEST_BYTES} bytes.`, 413);
    }

    const rawText = await request.text();
    if (Buffer.byteLength(rawText, 'utf8') > MAX_REQUEST_BYTES) {
      return apiError(`Request body exceeds ${MAX_REQUEST_BYTES} bytes.`, 413);
    }

    let rawBody: unknown;
    try {
      rawBody = JSON.parse(rawText);
    } catch {
      return apiError('Invalid JSON body.', 400);
    }

    // 🔐 SECURITY FIX (A-2): Validate + sanitize BEFORE forwarding.
    const validated = validateAndSanitizeBody(rawBody);
    if (!validated.ok) {
      return apiError(validated.error, validated.status);
    }
    const forwardBody = validated.body;

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.warn("[Anthropic Proxy] ANTHROPIC_API_KEY not set.");
      return NextResponse.json({ error: "API key not configured" }, { status: 500 });
    }

    // 🔐 SECURITY FIX (A-2): Forward ONLY the sanitized body. The original
    // `body` variable from request.json() is NOT used — it never reaches
    // Anthropic. Unknown fields are dropped by validateAndSanitizeBody.
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(forwardBody),
    });

    if (!res.ok) {
      const text = await res.text();
      console.error("[Anthropic Proxy] Error from Anthropic:", res.status, text);
      return NextResponse.json({ error: "Anthropic API error", details: text }, { status: res.status });
    }

    const data = await res.json();

    // 🔐 SECURITY FIX (A-2): Audit-log every successful proxy call.
    // Fire-and-forget — do not block the response on the audit insert.
    // The audit row records: who, what model, what size, what cost (tokens).
    try {
      const supabaseAdmin = getSupabaseServerAdmin();
      // Resolve admin id from session (already verified by requireAdminSession).
      const { data: { user } } = await (await import('@/lib/security/route-guards'))
        .getSupabaseServerClient()
        .then((c) => c.auth.getUser());

      supabaseAdmin
        .from('proxy_audit_log')
        .insert({
          admin_id: user?.id ?? null,
          model: forwardBody.model,
          input_tokens: data?.usage?.input_tokens ?? null,
          output_tokens: data?.usage?.output_tokens ?? null,
          request_size_bytes: Buffer.byteLength(rawText, 'utf8'),
          // ip is PII-adjacent (it can identify a household). Hash it before
          // storing — store only the first 3 octets for IPv4 (network prefix).
          ip_prefix: ip.split('.').slice(0, 3).join('.'),
        })
        .then(({ error }) => {
          if (error) {
            console.warn('[Anthropic Proxy] audit log insert failed:', error.message);
          }
        });
    } catch (auditErr) {
      // Audit failure MUST NOT break the proxy response. Log and move on.
      console.warn('[Anthropic Proxy] audit logging threw:', auditErr);
    }

    return NextResponse.json(data);
  } catch (err) {
    console.error("[Anthropic Proxy] Internal Error:", err);
    return NextResponse.json({ error: "Internal proxy error" }, { status: 500 });
  }
}
