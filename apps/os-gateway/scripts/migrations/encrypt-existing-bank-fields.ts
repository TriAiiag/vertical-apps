/**
 * 🔐 SECURITY FIX (P0-L7 / P0-L8): Backfill encryption for existing rows
 * CORRECTED-ADDED by Phase-6 audit (2026-09-02).
 *
 * File: apps/os-gateway/scripts/migrations/encrypt-existing-bank-fields.ts
 *
 * The submitted Phase-6 bundle's migrations (20260825000005 / _000006)
 * reference this script by name —
 *     pnpm tsx scripts/migrations/encrypt-existing-bank-fields.ts
 * — but the script was NOT in the zip. Without it, the encrypted columns
 * stay NULL forever, the verification query can never return 0, and the
 * plaintext DROP can never be enabled. This is the missing deliverable.
 *
 * What it does (per the migration's own documented contract):
 *   - Reads every farmers row where bank_account_number_encrypted IS NULL
 *     and bank_account_number IS NOT NULL (legacy plaintext).
 *   - Encrypts via field-crypto.ts (ChaCha20-Poly1305, fresh 96-bit nonce).
 *   - Verifies a roundtrip decrypt BEFORE keeping the envelope.
 *   - Blanks the plaintext columns AFTER the envelope is confirmed.
 *   - Same treatment for bank_ifsc_code → bank_ifsc_encrypted.
 *   - Same treatment for voice_signatures.symmetric_key →
 *     symmetric_key_encrypted (P0-L8; NOTE — on main/96faf9b no code ever
 *     writes symmetric_key, so the affected-row count should be 0; the
 *     script handles it anyway so the migration contract is satisfiable).
 *   - Prints the verification query the DBA must run before enabling the
 *     DROP migration.
 *
 * Run:
 *   cd apps/os-gateway
 *   FIELD_ENCRYPTION_KEY=<64-hex-chars> pnpm tsx scripts/migrations/encrypt-existing-bank-fields.ts
 *
 * Safety: idempotent (re-runs only touch rows where the envelope is still
 * NULL and plaintext still present). Fails closed if the key is missing or
 * malformed. Does NOT drop columns — that remains the DBA's explicit
 * follow-up migration.
 */
// 🔐 WO-IC-001 FINAL (T4) — W5 disposable-target fence (#145/7196510756).
// This script mutates farmer/order data with the service role. It must
// NEVER run against a live or production database. Fail-closed: it exits
// unless the operator explicitly sets TH_DISPOSABLE_TARGET=disposable,
// which must only ever be done for a disposable fixture database.
if (process.env.TH_DISPOSABLE_TARGET !== 'disposable') {
    console.error(
        '[fence] refuse-to-run (WO-IC-001): TH_DISPOSABLE_TARGET is not "disposable". ' +
        'This script may only run against a disposable fixture database.'
    );
    process.exit(1);
}

import { createClient } from '@supabase/supabase-js';
import { BankAccountCrypto, IfscCrypto, VoiceKeyCrypto, isEncrypted } from '../../src/lib/security/field-crypto';

function requireEnv(name: string): string {
    const v = process.env[name];
    if (!v) {
        console.error(`✋ ${name} is not set. Refusing to touch production data (fail-closed).`);
        process.exit(1);
    }
    return v;
}

const SUPABASE_URL = requireEnv('NEXT_PUBLIC_SUPABASE_URL');
const SERVICE_ROLE_KEY = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
// FIELD_ENCRYPTION_KEY is validated inside field-crypto on first use.

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
});

async function encryptRoundtrip(encrypt: (s: string) => string, decrypt: (s: string) => string, plaintext: string): Promise<string | null> {
    try {
        const envelope = encrypt(plaintext);
        if (!isEncrypted(envelope)) {
            console.error('   ✗ encrypt() did not produce an envelope');
            return null;
        }
        const roundtrip = decrypt(envelope);
        if (roundtrip !== plaintext) {
            console.error('   ✗ roundtrip decrypt mismatch — key/env instability; skipping row');
            return null;
        }
        return envelope;
    } catch (e) {
        console.error('   ✗ crypto error:', (e as Error).message);
        return null;
    }
}

async function backfillFarmers(): Promise<void> {
    const PAGE = 500;
    let processed = 0;
    let encrypted = 0;
    let offset = 0;

    for (;;) {
        const { data, error } = await supabase
            .from('farmers')
            .select('id, bank_account_number, bank_ifsc_code, bank_account_number_encrypted, bank_ifsc_encrypted')
            // 🔐 Round 10 (F5): the extra .not() below was ANDed with the .or()
            // above (PostgREST ANDs top-level filters), collapsing the filter to
            // "bank_account_number IS NOT NULL" — IFSC-only rows were never
            // selected, never backfilled, and the migration's verification query
            // (which uses OR) could never return 0.
            .or('bank_account_number.not.is.null,bank_ifsc_code.not.is.null')
            .range(offset, offset + PAGE - 1);
        if (error) throw new Error(`farmers read failed: ${error.message}`);
        if (!data || data.length === 0) break;

        for (const row of data) {
            processed++;
            const updates: Record<string, unknown> = {};

            if (row.bank_account_number && !row.bank_account_number_encrypted) {
                const envelope = await encryptRoundtrip(BankAccountCrypto.encrypt, BankAccountCrypto.decrypt, row.bank_account_number);
                if (envelope) {
                    updates.bank_account_number_encrypted = envelope;
                    updates.bank_account_number = null; // blank plaintext copy
                    encrypted++;
                }
            }
            if (row.bank_ifsc_code && !row.bank_ifsc_encrypted) {
                const envelope = await encryptRoundtrip(IfscCrypto.encrypt, IfscCrypto.decrypt, row.bank_ifsc_code);
                if (envelope) {
                    updates.bank_ifsc_encrypted = envelope;
                    updates.bank_ifsc_code = null;
                    encrypted++;
                }
            }

            if (Object.keys(updates).length > 0) {
                const { error: upErr } = await supabase.from('farmers').update(updates).eq('id', row.id);
                if (upErr) console.error(`   ✗ farmers ${row.id} update failed: ${upErr.message}`);
            }
        }

        offset += PAGE;
        if (data.length < PAGE) break;
    }
    console.log(`[farmers] scanned ${processed} rows with plaintext bank fields; wrote ${encrypted} envelopes.`);
}

async function backfillVoiceKeys(): Promise<void> {
    const { data, error } = await supabase
        .from('voice_signatures')
        .select('id, symmetric_key, symmetric_key_encrypted')
        .not('symmetric_key', 'is', null);
    if (error) {
        console.warn(`[voice_signatures] read failed (${error.message}) — skipping. NOTE: on main, no code writes symmetric_key; row count is expected to be 0.`);
        return;
    }
    let encrypted = 0;
    for (const row of data || []) {
        if (!row.symmetric_key_encrypted) {
            const envelope = await encryptRoundtrip(VoiceKeyCrypto.encrypt, VoiceKeyCrypto.decrypt, row.symmetric_key);
            if (envelope) {
                const { error: upErr } = await supabase
                    .from('voice_signatures')
                    .update({ symmetric_key_encrypted: envelope, symmetric_key: null })
                    .eq('id', row.id);
                if (upErr) console.error(`   ✗ voice_signatures ${row.id} update failed: ${upErr.message}`);
                else encrypted++;
            }
        }
    }
    console.log(`[voice_signatures] wrote ${encrypted} envelopes (expected 0 until a writer exists).`);
}

async function main(): Promise<void> {
    console.log('🔐 P0-L7/L-8 backfill — encrypting existing plaintext bank/voice fields');
    await backfillFarmers();
    await backfillVoiceKeys();
    console.log(`
✅ Backfill complete. DBA verification queries before enabling the DROP migrations:

  SELECT COUNT(*) AS unencrypted_rows FROM public.farmers
  WHERE (bank_account_number IS NOT NULL AND bank_account_number_encrypted IS NULL)
     OR (bank_ifsc_code      IS NOT NULL AND bank_ifsc_encrypted      IS NULL);
  -- must return 0

  SELECT COUNT(*) AS unencrypted_rows FROM public.voice_signatures
  WHERE symmetric_key IS NOT NULL AND symmetric_key_encrypted IS NULL;
  -- must return 0

Then enable the commented DROP blocks in a follow-up migration
(20260826000005_drop_plaintext_bank_fields.sql).
`);
}

main().catch((e) => {
    console.error('FATAL:', e);
    process.exit(1);
});
