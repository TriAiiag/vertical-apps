import { withErrorMonitoring } from '@/lib/sentry/error-monitor';
import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { apiSuccess, apiError } from "@/lib/api-utils";
import { getClientIP } from "@/lib/security/ip-utils";
import { withFarmerAuth } from "@/lib/security/with-auth";
import { sendWhatsAppAlert } from "@/lib/integrations/whatsapp";
import { BankAccountCrypto, IfscCrypto } from "@/lib/security/field-crypto"; // 🔐 P0-L7 write-path encryption (Phase-6 audit)

// r181 (Issue #145 part A / PR #146 adjudication):
//  - Identity: session.userId is an auth.users.id. Every lookup resolves the farmer
//    row through farmers.user_id (partial UNIQUE index) and writes target the
//    returned entity id — never session.userId directly.
//  - KYC: the pre-config gate reads payout_kyc_status (live column, default
//    'UNVERIFIED'; PR #142 adds the admin verification workflow with the same
//    'VERIFIED'/'REJECTED'/'SUSPENDED' domain). The route no longer self-stamps
//    payout_kyc_status='VERIFIED' — self-verification is closed.
//  - Alerts moved AFTER the committed update (r180: notification-before-commit
//    could announce a change that never happened).
//  - Input hardening: explicit-null = not provided; strings trimmed and length-
//    capped; bank account must be 5-20 digits (also closes the ≤4-char mask echo
//    edge in maskField); empty payloads are rejected.
//  - GET masks BOTH bank fields (IFSC was previously returned raw on GET while
//    POST masked it).
// Schema note: the *_encrypted envelope columns arrive with migration
// 20260825000005_encrypt_bank_fields.sql (PR #143 chain). The write path keeps the
// envelope form (L-7); see the r181 PR description for the ordering dependency.

interface PayoutSetupRequest {
  payout_upi_id?: string | null;
  bank_account_number?: string | null;
  bank_ifsc_code?: string | null;
}

const UPI_VPA_RE = /^[\w.-]{2,64}@[\w.-]{2,64}$/;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const BANK_ACCOUNT_RE = /^[0-9]{5,20}$/;

export const GET = withErrorMonitoring(withFarmerAuth(async (session, req) => {
  try {
    const ip = getClientIP(req as any);
    const isLimited = await checkRateLimit(ip, "farmer_payout_get", 20, 60 * 1000);
    if (isLimited) {
      return apiError("Rate limit exceeded.", 429);
    }

    const supabase = getSupabaseServerAdmin();

    const { data: farmer, error } = await supabase
      .from("farmers")
      .select("id, name, phone, payout_upi_id, bank_account_number, bank_account_number_encrypted, bank_ifsc_code, bank_ifsc_encrypted, payout_kyc_status, payout_upi_pending, payout_upi_change_requested_at")
      .eq("user_id", session.userId)
      .single();

    if (error) {
      // Error taxonomy (r181 shadow-B NB-2): only "no such row" is a 404;
      // schema/transient errors are 500s and must not masquerade as "not found".
      if (error.code === "PGRST116") {
        return apiError("Farmer record not found.", 404);
      }
      console.error("[payout-setup GET] Farmer lookup error:", error);
      return apiError("Internal server error reading payout details.", 500);
    }
    if (!farmer) {
      return apiError("Farmer record not found.", 404);
    }

    // r181 shadow-B SB-1: maskField returns '****'+last4, so a source whose
    // decrypted length is ≤4 would be echoed IN FULL inside the "mask". Legacy
    // rows written before validation existed are reachable on the READ side,
    // so short sources are nulled instead of masked. Masking stays a direct
    // BankAccountCrypto.mask / IfscCrypto.mask call — never a raw slice, which
    // would display ciphertext fragments on encrypted rows.
    const accountSource = farmer.bank_account_number_encrypted || farmer.bank_account_number;
    let bankAccountMasked: string | null = null;
    if (accountSource) {
      try {
        const plain = BankAccountCrypto.decrypt(accountSource);
        bankAccountMasked = plain && plain.length > 4 ? BankAccountCrypto.mask(accountSource) : null;
      } catch {
        bankAccountMasked = null; // corrupt envelope — never leak, never crash
      }
    }
    const ifscSource = farmer.bank_ifsc_encrypted || farmer.bank_ifsc_code;
    let ifscMasked: string | null = null;
    if (ifscSource) {
      try {
        const plain = IfscCrypto.decrypt(ifscSource);
        ifscMasked = plain && plain.length > 4 ? IfscCrypto.mask(ifscSource) : null;
      } catch {
        ifscMasked = null;
      }
    }

    return apiSuccess({
      farmer_id: farmer.id,
      payout_upi_id: farmer.payout_upi_id || null,
      payout_upi_pending: farmer.payout_upi_pending || null,
      payout_upi_change_requested_at: farmer.payout_upi_change_requested_at || null,
      // 🔐 P0-L7: masked display via field-crypto (envelope if present, legacy plaintext otherwise)
      bank_account_number: bankAccountMasked,
      // r181: IFSC masked on GET too (was raw here while POST masked it — inconsistent exposure)
      bank_ifsc_code: ifscMasked,
      payout_kyc_status: farmer.payout_kyc_status || "UNVERIFIED",
    });
  } catch (err: unknown) {
    console.error("[payout-setup GET] Error:", err);
    return apiError("Internal server error reading payout details.", 500);
  }
}), { route: '/api/farmer/payout-setup', method: 'GET' });

export const POST = withErrorMonitoring(withFarmerAuth(async (session, req) => {
  try {
    const ip = getClientIP(req as any);
    const isLimited = await checkRateLimit(ip, "farmer_payout_post", 10, 60 * 1000);
    if (isLimited) {
      return apiError("Rate limit exceeded.", 429);
    }

    let body: PayoutSetupRequest;
    try {
      body = (await req.json()) as PayoutSetupRequest;
    } catch {
      return apiError("Request body must be valid JSON.", 400);
    }
    if (!body || typeof body !== "object") {
      return apiError("Request body must be a JSON object.", 400);
    }

    // r181: explicit null = field not provided (previously null slipped past the
    // truthiness validation but still triggered writes/alerts).
    const upiId = typeof body.payout_upi_id === "string" ? body.payout_upi_id.trim() : undefined;
    const bankAccount = typeof body.bank_account_number === "string" ? body.bank_account_number.trim() : undefined;
    const ifscCode = typeof body.bank_ifsc_code === "string" ? body.bank_ifsc_code.trim().toUpperCase() : undefined;

    if (upiId !== undefined && !UPI_VPA_RE.test(upiId)) {
      return apiError("Invalid UPI VPA format.", 400);
    }
    if (ifscCode !== undefined && !IFSC_RE.test(ifscCode)) {
      return apiError("Invalid IFSC code format.", 400);
    }
    if (bankAccount !== undefined && !BANK_ACCOUNT_RE.test(bankAccount)) {
      return apiError("Invalid bank account number — expected 5-20 digits.", 400);
    }
    if (upiId === undefined && bankAccount === undefined && ifscCode === undefined) {
      return apiError("Nothing to update — provide at least one payout field.", 400);
    }

    const supabase = getSupabaseServerAdmin();

    // Resolve the farmer row through farmers.user_id BEFORE any check or write.
    const { data: farmerRow, error: farmerRowError } = await supabase
      .from("farmers")
      .select("id, phone, payout_kyc_status")
      .eq("user_id", session.userId)
      .single();

    if (farmerRowError) {
      // Error taxonomy (r181 shadow-B NB-2): only "no such row" is a 404.
      if (farmerRowError.code === "PGRST116") {
        return apiError("Farmer record not found.", 404);
      }
      console.error("[payout-setup POST] Farmer lookup error:", farmerRowError);
      return apiError("Internal server error updating payout details.", 500);
    }
    if (!farmerRow) {
      return apiError("Farmer record not found.", 404);
    }
    const farmerId = farmerRow.id;

    // Domain: Payout configuration requires KYC VERIFIED. payout_kyc_status is the
    // live column (20260818100002); 'VERIFIED' matches PR #142's admin workflow
    // domain. Self-verification stays closed — this route never stamps it.
    if (farmerRow.payout_kyc_status !== "VERIFIED") {
      return apiError("KYC must be verified before configuring payout methods.", 403);
    }

    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (upiId !== undefined) {
      updatePayload.payout_upi_pending = upiId;
      updatePayload.payout_upi_change_requested_at = new Date().toISOString();
    }
    // 🔐 P0-L7 write path: envelopes in the *_encrypted columns; the legacy
    // plaintext copies are blanked. Requires 20260825000005 (PR #143 chain).
    if (bankAccount !== undefined) {
      updatePayload.bank_account_number_encrypted = BankAccountCrypto.encrypt(bankAccount);
      updatePayload.bank_account_number = null; // blank the legacy plaintext copy
    }
    if (ifscCode !== undefined) {
      updatePayload.bank_ifsc_encrypted = IfscCrypto.encrypt(ifscCode);
      updatePayload.bank_ifsc_code = null; // blank the legacy plaintext copy
    }

    const { data: updated, error: updateError } = await supabase
      .from("farmers")
      .update(updatePayload)
      .eq("id", farmerId)
      .select("id, payout_upi_id, bank_ifsc_encrypted, bank_ifsc_code, payout_kyc_status, payout_upi_pending, payout_upi_change_requested_at")
      .single();

    if (updateError || !updated) {
      console.error("[payout-setup POST] Database error:", updateError);
      return apiError("An error occurred updating payout details. Please try again.", 500);
    }

    // r181: alerts fire only AFTER the update commits (r180: notification-before-
    // commit could announce a change that never happened). A failed alert is
    // logged, not surfaced to the farmer as a failed update.
    // r181 shadow-B NB-1: IFSC-only changes alert too — a stolen session must not
    // be able to alter payout routing with zero out-of-band signal.
    if (farmerRow.phone) {
      const alertTexts: string[] = [];
      if (upiId !== undefined) {
        alertTexts.push("SECURITY ALERT: Your Jayeon OS payout UPI ID change has been initiated. If you did not request this, contact support immediately.");
      }
      if (bankAccount !== undefined || ifscCode !== undefined) {
        alertTexts.push("SECURITY ALERT: Your Jayeon OS bank account details change has been initiated. If you did not request this, contact support immediately.");
      }
      for (const text of alertTexts) {
        try {
          await sendWhatsAppAlert(farmerRow.phone, text);
        } catch (alertErr) {
          console.error("[payout-setup POST] payout change alert failed:", alertErr);
        }
      }
    }

    // 🔐 P0-L7: strip raw crypto envelopes / plaintext columns from the response.
    const { bank_ifsc_encrypted, bank_ifsc_code, bank_account_number, bank_account_number_encrypted, ...payoutSafe } = updated as Record<string, unknown>;
    return apiSuccess({
      message: upiId !== undefined
        ? "UPI change staged. It will be activated after 24 hours for security."
        : "Farmer payout receiving options successfully updated.",
      payout: {
        ...payoutSafe,
        bank_ifsc_masked: bank_ifsc_encrypted ? IfscCrypto.mask(String(bank_ifsc_encrypted)) : null,
      },
    });
  } catch (err: unknown) {
    console.error("[payout-setup POST] Error:", err);
    return apiError("Internal server error updating payout details.", 500);
  }
}), { route: '/api/farmer/payout-setup', method: 'POST' });
