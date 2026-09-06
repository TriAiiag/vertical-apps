/**
 * apps/ai-api-gateway/src/routes.ts
 *
 * HMAC-signed internal requests to Python orchestrator.
 * Streaming SSE proxy with token checkpoint billing.
 * Concurrency tracking with GREATEST(0, active_streams - 1) decrement.
 * V125 Production Readiness: Idempotency, Lock-Stealing, Re-Select Deadlocks.
 */

import crypto from 'crypto';
import { once } from 'events';
import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import fastifyJwt from '@fastify/jwt';
import fastifyRateLimit from '@fastify/rate-limit';
import cors from '@fastify/cors';

function safeParseResult(raw: string | null): any {
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return raw; }
}

// Custom anySignal since AbortSignal.any crashes in older environments
function anySignal(signals: AbortSignal[]): AbortSignal {
  const controller = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      return controller.signal;
    }
    signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
}

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_KEY!
);

const PYTHON_ORCHESTRATOR_URL = process.env.PYTHON_ORCHESTRATOR_URL!;
const HMAC_SECRET = process.env.INTERNAL_HMAC_SECRET!;

// ─────────────────────────────────────────────────────────────────────────────
// HMAC SIGNER
// ─────────────────────────────────────────────────────────────────────────────

function signRequest(
  method: string,
  path: string,
  body: Buffer,
  timestamp: string,
  nonce: string
): string {
  const bodyHash = crypto.createHash('sha256').update(body).digest('hex');
  const canonical = [method, path, '', timestamp, nonce, bodyHash].join('\n');
  return crypto
    .createHmac('sha256', HMAC_SECRET)
    .update(canonical)
    .digest('base64');
}

function buildHmacHeaders(
  method: string,
  path: string,
  body: Buffer
): Record<string, string> {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const nonce = crypto.randomUUID();
  const signature = signRequest(method, path, body, timestamp, nonce);
  return {
    'X-Timestamp': timestamp,
    'X-Nonce': nonce,
    'X-Signature': signature,
    'Content-Type': 'application/json',
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// REQUEST SCHEMA
// ─────────────────────────────────────────────────────────────────────────────

const OrchestrateBodySchema = z.object({
  userRequest: z.string().min(1).max(10_000),
  tenantId: z.string().uuid(),
  runId: z.string().uuid().optional(),
});

// ─────────────────────────────────────────────────────────────────────────────
// CONCURRENCY TRACKER
// ─────────────────────────────────────────────────────────────────────────────

async function incrementActiveStreams(tenantId: string): Promise<void> {
  await supabase.rpc('increment_active_streams', { p_tenant_id: tenantId });
}

async function decrementActiveStreams(tenantId: string): Promise<void> {
  await supabase.rpc('decrement_active_streams_safe', { p_tenant_id: tenantId });
}

// ─────────────────────────────────────────────────────────────────────────────
// TOKEN CHECKPOINT BILLING
// ─────────────────────────────────────────────────────────────────────────────

interface TokenCheckpoint {
  runId: string;
  tokensCheckpointed: number;
  timestamp: number;
}

async function recordCheckpoint(cp: TokenCheckpoint): Promise<void> {
  await supabase.from('token_checkpoints').upsert({
    run_id: cp.runId,
    tokens_checkpointed: cp.tokensCheckpointed,
    checkpointed_at: new Date(cp.timestamp).toISOString(),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN ROUTE
// ─────────────────────────────────────────────────────────────────────────────

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  
  // CORS Support
  await (app as any).register(cors, {
    origin: process.env.CORS_ALLOWED_ORIGINS ? process.env.CORS_ALLOWED_ORIGINS.split(',') : false,
  });

  // Global Flood Protection Context
  await (app as any).register(fastifyRateLimit, {
    max: 100,
    timeWindow: '1 minute',
    allowList: (req: any) => {
      // FIX: Check X-Internal-Token header instead of IP string matching which can be spoofed
      return req.headers['x-internal-token'] === process.env.INTERNAL_HMAC_SECRET;
    }
  });

  // Health endpoint (exempt from rate limits)
  app.get('/health', { config: { rateLimit: false } }, async () => ({
    status: 'ok',
    service: 'ai-api-gateway',
    timestamp: new Date().toISOString(),
  }));

  // Protected Encapsulation Context
  app.register(async (protectedApp) => {

    protectedApp.register(fastifyJwt, {
      secret: process.env.SUPABASE_JWT_SECRET!
    });

    protectedApp.addHook('onRequest', async (req, reply) => {
      try {
        await req.jwtVerify();
      } catch (err) {
        return reply.code(401).send({ error: 'Unauthorized', message: 'Invalid or missing JWT' });
      }
      
      const user = req.user as any;
      if (!user || !user.role || !['authenticated', 'service_role'].includes(user.role)) {
        return reply.code(401).send({ error: 'Unauthorized role' });
      }
    });

    (protectedApp as any).register(fastifyRateLimit, {
      nameSpace: 'userLimit',
      max: (req: any) => (req.user as any)?.role === 'service_role' ? 100000 : 10,
      timeWindow: '1 minute',
      keyGenerator: (req: any) => (req.user as any)?.sub || req.ip
    });

    // ── PHANTOM STATUS ENDPOINT ──────────────────────────────────────────────
    protectedApp.get('/v1/orchestrate/:runId', async (request: FastifyRequest<{ Params: { runId: string } }>, reply: FastifyReply) => {
      const runId = request.params.runId;
      const user = request.user as any;
      const tenantId = user.role !== 'service_role' ? user.sub : undefined;

      const uuidCheck = z.string().uuid().safeParse(runId);
      if (!uuidCheck.success) return reply.code(400).send({ error: 'Invalid runId' });

      let query = supabase.from('pipeline_runs').select('status, result').eq('run_id', runId);
      if (tenantId) query = query.eq('tenant_id', tenantId);

      const { data, error } = await query.single();
      if (error || !data) {
        return reply.code(404).send({ error: 'NotFound', message: 'Run not found' });
      }

      return reply.code(200).send({
        status: data.status,
        result: safeParseResult(data.result),
      });
    });

    // ── MAIN ORCHESTRATION ───────────────────────────────────────────────────
    protectedApp.post('/v1/orchestrate', async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = OrchestrateBodySchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.code(422).send({
          error: 'InvalidRequest',
          message: 'Payload failed Zod validation',
          details: parseResult.error.issues,
        });
      }

      const { userRequest, tenantId, runId } = parseResult.data;

      // IDOR `user.sub` Hardening
      const user = request.user as any;
      const jwtSub = user.sub as string | undefined;
      if (user.role !== 'service_role' && (!jwtSub || tenantId !== jwtSub)) {
        return reply.code(403).send({ error: 'Forbidden', message: 'Tenant ID mismatch' });
      }

      const effectiveRunId = runId || crypto.randomUUID();
      const lockId = crypto.randomUUID();
      const currentTimestamp = new Date().toISOString();

      // ── IDEMPOTENCY & LOCK STEALING ────────────────────────────────────────
      let attempts = 0;
      const maxAttempts = 3;
      let lockAcquired = false;

      while (attempts < maxAttempts && !lockAcquired) {
        attempts++;
        const { error: insertError } = await supabase.from('pipeline_runs').insert({
          run_id: effectiveRunId,
          tenant_id: tenantId,
          status: 'pending',
          last_heartbeat_at: currentTimestamp,
          lock_id: lockId
        });

        if (!insertError) {
          lockAcquired = true;
          break;
        }

        if (insertError.code === '23503') { // Foreign Key Violation
          return reply.code(400).send({ error: 'Invalid tenant ID' });
        }

        if (insertError.code === '23505') { // Unique Violation
          const { data: existingRow, error: selectError } = await supabase
            .from('pipeline_runs')
            .select('*')
            .eq('run_id', effectiveRunId)
            .eq('tenant_id', tenantId)
            .single();

          if (selectError || !existingRow) {
            return reply.code(403).send({ error: 'Forbidden or NotFound' });
          }

          if (existingRow.status === 'completed') {
            return reply.code(200).send({
              status: 'completed',
              result: safeParseResult(existingRow.result)
            });
          }

          if (existingRow.status === 'failed') {
            // Lock-Steal Atomic Update for expired OR failed
            const sixMinutesAgo = new Date(Date.now() - 6 * 60 * 1000).toISOString();
            const { data: updated, error: updateError } = await supabase
              .from('pipeline_runs')
              .update({
                status: 'pending',
                last_heartbeat_at: currentTimestamp,
                lock_id: lockId
              })
              .eq('run_id', effectiveRunId)
              .eq('tenant_id', tenantId)
              .or(`status.eq.failed,and(status.eq.pending,last_heartbeat_at.lt.${sixMinutesAgo})`)
              .select();

            if (!updateError && updated && updated.length === 1) {
              lockAcquired = true;
              break;
            } else {
              // Re-Select Deadlock Fix
              const { data: reselect } = await supabase.from('pipeline_runs').select('status, result').eq('run_id', effectiveRunId).eq('tenant_id', tenantId).single();
              if (reselect?.status === 'completed') {
                return reply.code(200).send({ status: 'completed', result: safeParseResult(reselect.result) });
              } else if (reselect?.status === 'pending') {
                return reply.code(409).send({ error: 'Conflict', message: 'Run is already processing' });
              } else if (reselect?.status === 'failed') {
                continue; // Loop back up to try to acquire lock again
              } else {
                return reply.code(500).send({ error: 'Concurrency resolution failed' });
              }
            }
          }

          if (existingRow.status === 'pending') {
            const sixMinutesAgoTs = Date.now() - 6 * 60 * 1000;
            if (new Date(existingRow.last_heartbeat_at).getTime() < sixMinutesAgoTs) {
              // Lock is expired, try to steal
              const sixMinutesAgoStr = new Date(sixMinutesAgoTs).toISOString();
              const { data: updated } = await supabase
                .from('pipeline_runs')
                .update({ status: 'pending', last_heartbeat_at: currentTimestamp, lock_id: lockId })
                .eq('run_id', effectiveRunId)
                .eq('tenant_id', tenantId)
                .or(`status.eq.failed,and(status.eq.pending,last_heartbeat_at.lt.${sixMinutesAgoStr})`)
                .select();

              if (updated && updated.length === 1) {
                lockAcquired = true;
                break;
              } else {
                continue;
              }
            } else {
              return reply.code(409).send({ error: 'Conflict', message: 'Run is already processing' });
            }
          }
        }
      }

      if (!lockAcquired) {
        return reply.code(500).send({ error: 'Failed to acquire idempotency lock' });
      }

      // ───────────────────────────────────────────────────────────────────────

      await incrementActiveStreams(tenantId);

      const body = Buffer.from(JSON.stringify({
        user_request: userRequest,
        tenant_id: tenantId,
        run_id: effectiveRunId,
        lock_id: lockId // Fencing token
      }));

      const hmacHeaders = buildHmacHeaders('POST', '/orchestrate', body);

      const abortController = new AbortController();
      request.raw.on('close', () => abortController.abort());

      let pythonResponse: Response;
      try {
        pythonResponse = await fetch(`${PYTHON_ORCHESTRATOR_URL}/orchestrate`, {
          method: 'POST',
          headers: hmacHeaders,
          body,
          signal: anySignal([abortController.signal, AbortSignal.timeout(30 * 60 * 1000)])
        });
      } catch (err: any) {
        await decrementActiveStreams(tenantId);
        
        // Mid-Execution Leak Fix: Only execute Compensating Transaction on connection-phase errors
        if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND' || err.message?.includes('fetch failed') || err.name === 'TimeoutError' || err.message?.includes('ECONNRESET') || err.message?.includes('Premature close')) {
          await supabase.from('pipeline_runs').update({ status: 'failed', lock_id: null })
            .eq('run_id', effectiveRunId).eq('lock_id', lockId).eq('status', 'pending');
        }
        
        return reply.code(503).send({
          error: 'OrchestratorUnavailable',
          message: err.message,
        });
      }

      if (!pythonResponse.ok) {
        await decrementActiveStreams(tenantId);
        
        // Synchronous 4xx/500: Do compensating transaction (NEVER on 504)
        if (pythonResponse.status !== 504) {
          await supabase.from('pipeline_runs').update({ status: 'failed', lock_id: null })
            .eq('run_id', effectiveRunId).eq('lock_id', lockId).eq('status', 'pending');
        }

        return reply.code(pythonResponse.status).send({
          error: 'OrchestratorError',
          status: pythonResponse.status,
        });
      }

      // ── STREAM SSE BACK TO CLIENT ────────────────────────────────────────────
      reply.hijack();
      reply.raw.writeHead(200, {
        'Content-Type':      'text/event-stream',
        'Cache-Control':     'no-cache',
        'Connection':        'keep-alive',
        'X-Accel-Buffering': 'no',
      });

      if (!pythonResponse.body) {
        await decrementActiveStreams(tenantId);
        return reply.code(500).send({ error: 'Orchestrator returned empty body' });
      }
      
      const reader = pythonResponse.body.getReader();
      const decoder = new TextDecoder();
      let lastCheckpointTokens = 0;
      let lineBuffer = '';
      let lastDbUpdateTime = Date.now();

      let lastCheckpointUpdate = Date.now();
      
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          lineBuffer += chunk;

          if (lineBuffer.includes('\n')) {
            const lines = lineBuffer.split('\n');
            lineBuffer = lines.pop() || '';
            for (const line of lines) {
              if (line.startsWith('data: ') && line.includes('token_checkpoint')) {
                try {
                  const data = JSON.parse(line.slice(6));
                  if (data.tokens_total) {
                    lastCheckpointTokens = data.tokens_total;
                    
                    if (Date.now() - lastCheckpointUpdate > 5000) {
                      lastCheckpointUpdate = Date.now();
                      recordCheckpoint({
                        runId: effectiveRunId,
                        tokensCheckpointed: lastCheckpointTokens,
                        timestamp: Date.now(),
                      }).catch((e) => app.log.error({ err: e, runId: effectiveRunId }, 'Checkpoint billing failed'));
                    }
                  }
                } catch { /* non-fatal */ }
              }
            }
          }

          const canContinue = reply.raw.write(chunk);
          if (!canContinue) {
            const ac = new AbortController();
            const onClose = () => ac.abort();
            reply.raw.once('close', onClose);
            reply.raw.once('error', onClose);
            try {
              await once(reply.raw, 'drain', { signal: ac.signal });
            } catch (err: any) {
              if (err.name === 'AbortError') break;
              throw err;
            } finally {
              reply.raw.removeListener('close', onClose);
              reply.raw.removeListener('error', onClose);
            }
          }
        }
      } catch (err: any) {
        // Mid-execution client disconnects or aborts (e.g. tab closed) DO NOT trigger Compensating Transaction
        app.log.error({ err, runId: effectiveRunId }, 'Orchestrator stream error');
        if (!reply.raw.destroyed) {
          reply.raw.write(
            `data: ${JSON.stringify({
              event: 'stream_error',
              checkpointed_tokens: lastCheckpointTokens,
              message: err.message,
            })}\n\n`
          );
        }
      } finally {
        await reader.cancel();
        try { await decrementActiveStreams(tenantId); } catch (e) {}
        // Final flush
        if (lastCheckpointTokens > 0) {
          recordCheckpoint({
            runId: effectiveRunId,
            tokensCheckpointed: lastCheckpointTokens,
            timestamp: Date.now(),
          }).catch(() => {});
        }
        reply.raw.end();
      }
      return;
    });
  });
}

// ── BOOTSTRAP FASTIFY ────────────────────────────────────────────────────────
if (require.main === module) {
  const fastify = require('fastify')({ 
    logger: true,
    trustProxy: ['127.0.0.0/8', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '::1', 'fd00::/8']
  });
  fastify.register(registerRoutes);
  fastify.listen({ port: parseInt(process.env.PORT || '3001'), host: '0.0.0.0' }, (err: any, address: string) => {
    if (err) {
      fastify.log.error(err);
      process.exit(1);
    }
    console.log(`JayeoneOS Gateway listening at ${address}`);
  });

  // Graceful shutdown — prevents active_streams counter leak on deploy/restart
  const shutdown = async (signal: string) => {
    console.log(`${signal} received. Shutting down gracefully...`);
    try {
      await fastify.close();
    } catch (err) {
      console.error('Error during shutdown:', err);
    }
    process.exit(0);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
