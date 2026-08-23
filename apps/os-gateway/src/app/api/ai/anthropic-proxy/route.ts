import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/security/route-guards";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIP } from "@/lib/security/ip-utils";
import { getSupabaseServerAdmin } from "@/lib/supabase";

// 🔐 SECURITY FIX (A-2): Model allowlist. Pin to vetted production models only.
const ALLOWED_MODELS = new Set<string>([
  'claude-3-5-haiku-20241022',
  'claude-3-5-sonnet-20241022',
  'claude-3-haiku-20240307',
  'claude-3-sonnet-20240229',
]);

// 🔐 SECURITY FIX (A-2): Hard cap on max_tokens to prevent expensive runaway completions.
const MAX_TOKENS = 4096;

const MAX_MESSAGES = 50;
const MAX_MESSAGE_BYTES = 100 * 1024;        // 100 KB per message
const MAX_REQUEST_BYTES = 1024 * 1024;      // 1 MB total request body

const ALLOWED_ROLES = new Set(['user', 'assistant']);
const ALLOWED_CONTENT_BLOCK_TYPES = new Set(['text', 'image']);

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

function validateAndSanitizeBody(rawBody: unknown): {
  ok: true;
  body: { model: string; max_tokens: number; messages: ValidatedMessage[]; [k: string]: unknown };
} | { ok: false; error: string; status: number } {
  if (typeof rawBody !== 'object' || rawBody === null || Array.isArray(rawBody)) {
    return { ok: false, error: 'Request body must be a JSON object.', status: 400 };
  }
  const b = rawBody as Record<string, unknown>;

  // 1. Model allowlist check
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

  // 2. max_tokens cap
  const requestedTokens = typeof b.max_tokens === 'number' && Number.isFinite(b.max_tokens)
    ? Math.floor(b.max_tokens)
    : MAX_TOKENS;
  const max_tokens = Math.max(1, Math.min(requestedTokens, MAX_TOKENS));

  // 3. messages array validation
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
            error: `messages[${i}].content[${j}] has invalid payload for type "${type}".`,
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

    const contentBytes = typeof content === 'string'
      ? Buffer.byteLength(content, 'utf8')
      : Buffer.byteLength(JSON.stringify(content), 'utf8');
    if (contentBytes > MAX_MESSAGE_BYTES) {
      return {
        ok: false,
        error: `messages[${i}] exceeds ${MAX_MESSAGE_BYTES} bytes.`,
        status: 400,
      };
    }

    sanitizedMessages.push({ role: role as 'user' | 'assistant', content });
  }

  // 🔐 SECURITY FIX (A-2): Strip client system prompt and inject defensive server-controlled system prompt
  const forwardBody: { model: string; max_tokens: number; system: string; messages: ValidatedMessage[]; [k: string]: unknown } = {
    model,
    max_tokens,
    system: "You are the Jayeon OS AI Assistant. Respond helpfully, accurately, and adhere strictly to sovereign security policies and data privacy standards.",
    messages: sanitizedMessages,
  };

  if (typeof b.temperature === 'number' && Number.isFinite(b.temperature)) {
    forwardBody.temperature = Math.max(0, Math.min(1, b.temperature));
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

    // 🔐 AUDIT LOG (Safe fire-and-forget with error catching)
    try {
      const supabaseAdmin = getSupabaseServerAdmin();
      supabaseAdmin
        .from('proxy_audit_log')
        .insert({
          model: forwardBody.model,
          input_tokens: data?.usage?.input_tokens ?? null,
          output_tokens: data?.usage?.output_tokens ?? null,
          request_size_bytes: Buffer.byteLength(rawText, 'utf8'),
          ip_prefix: ip ? ip.split('.').slice(0, 3).join('.') : 'unknown',
        })
        .then((res: { error: any }) => {
          if (res?.error) console.warn('[Anthropic Proxy] Audit log insert warning:', res.error.message);
        })
        .catch((e: unknown) => console.warn('[Anthropic Proxy] Audit log promise catch:', e));
    } catch (auditErr) {
      console.warn('[Anthropic Proxy] Audit logging threw:', auditErr);
    }

    return NextResponse.json(data);
  } catch (err) {
    console.error("[Anthropic Proxy] Internal Error:", err);
    return NextResponse.json({ error: "Internal proxy error" }, { status: 500 });
  }
}
