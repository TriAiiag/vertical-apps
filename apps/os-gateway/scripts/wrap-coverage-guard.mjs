#!/usr/bin/env node
/**
 * wrap-coverage guard — #34 chaos layer Phase 1 tripwire companion.
 *
 * Fails (exit 1) when any money-route external-call site from the #34 r2
 * inventory loses its resilience-policy wrap (silent drift protection), or
 * when any of the five unhappy-path scenario specs disappears.
 *
 * Usage: node scripts/wrap-coverage-guard.mjs   (from apps/os-gateway/)
 * Wire into CI as a required check alongside tsc/lint/jest.
 */

import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

// The #34 r2 money-route external-call inventory (verified on 92f6c33).
// file is relative to apps/os-gateway/; expect is a regex that must match.
const WRAPPED_SITES = [
  {
    file: 'src/features/checkout/payment-provider.ts',
    expect: /fireWithPolicy\(razorpayPolicy,\s*\(\)\s*=>\s*\n\s*instance\.orders\.create/,
    site: 'Razorpay orders.create (checkout)',
  },
  {
    file: 'src/app/api/cron/process-refunds/route.ts',
    expect: /rpcWithPolicy(?:<any>)?\('claim_pending_refund'/,
    site: 'claim_pending_refund RPC (refund queue claim)',
  },
  {
    file: 'src/app/api/cron/process-refunds/route.ts',
    expect: /fireWithPolicy\(razorpayPolicy,\s*\(\)\s*=>\s*\n?\s*razorpay\.orders\.fetchPayments/,
    site: 'Razorpay orders.fetchPayments (refund)',
  },
  {
    file: 'src/app/api/cron/process-refunds/route.ts',
    expect: /fireWithPolicy\(razorpayPolicy,\s*\(\)\s*=>\s*\n?\s*razorpay\.payments\.fetchMultipleRefund/,
    site: 'Razorpay payments.fetchMultipleRefund (dedupe pre-check)',
  },
  {
    file: 'src/app/api/cron/process-refunds/route.ts',
    expect: /fireWithPolicy\(razorpayPolicy,\s*\(\)\s*=>\s*\n?\s*razorpay\.payments\.refund/,
    site: 'Razorpay payments.refund (money mutation)',
  },
  {
    file: 'src/app/api/cron/payment-expiry/route.ts',
    expect: /rpcWithPolicy\('expire_unpaid_orders'/,
    site: 'expire_unpaid_orders RPC',
  },
  {
    file: 'src/app/api/orders/[id]/cancel/route.ts',
    expect: /rpcWithPolicy(?:<any>)?\('cancel_order_and_restore_stock'/,
    site: 'cancel_order_and_restore_stock RPC',
  },
  {
    file: 'src/app/api/orders/webhook/route.ts',
    expect: /rpcWithPolicy(?:<[^>]*>)?\(\s*['"]fail_order_and_release_inventory['"]/,
    site: 'fail_order_and_release_inventory RPC (webhook payment.failed)',
  },

  // ── Post-phase-1 money routes (extension 2026-09-15, #34 maintenance) ──
  // The r2 inventory above froze at 92f6c33 (2026-09-11). Three money
  // routes landed AFTER it — PR #37 (async payout, #35), PR #38
  // (release-escrow, #32), PR #57 (A1 digest, #55) — each wrapped from
  // day one by convention, but UNPINNED: a silent unwrap would have left
  // this guard green. This extension closes that coverage escape.
  // Charter boundary (deliberate non-pins, so reviewers don't re-derive):
  //   * WhatsApp/Meta send (whatsapp.ts) — notification lane, not money;
  //     hang-guarded by 15s AbortSignal.timeout (A1 hardening) and
  //     at-least-once by design (claim-first log + covered_payout_ids
  //     anti-join). Breaker semantics add nothing to a once-daily digest.
  //   * admin/payouts/[id]/review — session-authed manual gate, DB-only,
  //     human-frequency. Not an external-call site.
  {
    file: 'src/app/api/cron/payout/route.ts',
    expect: /rpcWithPolicy(?:<[^>]*>)?\(\s*"claim_payout_for_processing"/,
    site: 'claim_payout_for_processing RPC (payout queue claim, #35/PR #37)',
  },
  {
    file: 'src/app/api/cron/payout/route.ts',
    expect: /rpcWithPolicy(?:<[^>]*>)?\(\s*"settle_payout_tcs"/,
    site: 'settle_payout_tcs RPC (payout atomic settle, #35/PR #37)',
  },
  {
    file: 'src/app/api/cron/release-escrow/route.ts',
    expect: /rpcWithPolicy(?:<[^>]*>)?\(\s*"find_releaseable_orders"/,
    site: 'find_releaseable_orders RPC (escrow release scan, #32/PR #38)',
  },
  {
    file: 'src/app/api/cron/release-escrow/route.ts',
    expect: /rpcWithPolicy(?:<[^>]*>)?\(\s*"release_escrow_for_order"/,
    site: 'release_escrow_for_order RPC (escrow release money mutation, #32/PR #38)',
  },
  {
    file: 'src/app/api/cron/release-escrow/route.ts',
    expect: /rpcWithPolicy(?:<[^>]*>)?\(\s*"mark_holds_of_refunded_orders"/,
    site: 'mark_holds_of_refunded_orders RPC (F-1 housekeeping, #32/PR #38)',
  },
  {
    file: 'src/app/api/cron/payout-digest/route.ts',
    expect: /rpcWithPolicy(?:<[^>]*>)?\(\s*"claim_payout_digest_batch"/,
    site: 'claim_payout_digest_batch RPC (A1 digest claim, #55/PR #57)',
  },
  {
    file: 'src/app/api/cron/payout-digest/route.ts',
    expect: /rpcWithPolicy(?:<[^>]*>)?\(\s*"mark_payout_digest_sent"/,
    site: 'mark_payout_digest_sent RPC (A1 digest completion mark, #55/PR #57)',
  },
];

// The five unhappy-path scenario specs (S1–S5) — named .test.ts so jest runs them.
const SCENARIO_SPECS = [
  'src/__tests__/chaos/s1-lost-ack-retry-storm.test.ts',
  'src/__tests__/chaos/s2-redis-partition-mid-lock.test.ts',
  'src/__tests__/chaos/s3-third-party-hang-breaker.test.ts',
  'src/__tests__/chaos/s4-slow-network-budget.test.ts',
  'src/__tests__/chaos/s5-lock-orphan-until-ttl.test.ts',
];

const failures = [];

for (const { file, expect, site } of WRAPPED_SITES) {
  const path = join(root, file);
  if (!existsSync(path)) {
    failures.push(`MISSING FILE: ${file} (${site}) — inventory site file gone`);
    continue;
  }
  const content = readFileSync(path, 'utf8');
  if (!expect.test(content)) {
    failures.push(`UNWRAPPED: ${site} — ${file} no longer matches ${expect}`);
  }
}

for (const spec of SCENARIO_SPECS) {
  if (!existsSync(join(root, spec))) {
    failures.push(`MISSING SPEC: ${spec} — an S1–S5 tripwire disappeared`);
  }
}

if (failures.length > 0) {
  console.error(`❌ wrap-coverage guard FAILED (${failures.length}):`);
  for (const f of failures) console.error(`  - ${f}`);
  console.error('\nMoney-route external calls must go through src/lib/resilience/policies.ts');
  console.error('(fireWithPolicy / rpcWithPolicy). See docs/chaos/gap-register.md and #34.');
  process.exit(1);
}

console.log(
  `✅ wrap-coverage guard passed: ${WRAPPED_SITES.length} inventory sites wrapped, ${SCENARIO_SPECS.length} scenario specs present.`
);
