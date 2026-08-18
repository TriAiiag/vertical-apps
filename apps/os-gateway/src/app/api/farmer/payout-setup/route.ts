import { withErrorMonitoring } from '@/lib/sentry/error-monitor';
import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { apiSuccess, apiError } from "@/lib/api-utils";
import { getClientIP } from "@/lib/security/ip-utils";
import { withFarmerAuth } from "@/lib/security/with-auth";
import { sendWhatsAppAlert } from "@/lib/integrations/whatsapp";

interface PayoutSetupRequest {
  farmer_id: string;
  payout_upi_id?: string;
  bank_account_number?: string;
  bank_ifsc_code?: string;
}

export const GET = withErrorMonitoring(withFarmerAuth(async (session, req) => {
  try {
    const ip = getClientIP(req as any);
    const isLimited = await checkRateLimit(ip, "farmer_payout_get", 20, 60 * 1000);
    if (isLimited) {
      return apiError("Rate limit exceeded.", 429);
    }

    const farmerId = session.userId;

    const supabase = getSupabaseServerAdmin();
    const { data: farmer, error } = await supabase
      .from("farmers")
      .select("id, name, phone, payout_upi_id, bank_account_number, bank_ifsc_code, payout_kyc_status, payout_upi_pending, payout_upi_change_requested_at")
      .eq("id", farmerId)
      .single();

    if (error || !farmer) {
      return apiError("Farmer record not found.", 404);
    }

    return apiSuccess({
      farmer_id: farmer.id,
      payout_upi_id: farmer.payout_upi_id || null,
      payout_upi_pending: farmer.payout_upi_pending || null,
      payout_upi_change_requested_at: farmer.payout_upi_change_requested_at || null,
      bank_account_number: farmer.bank_account_number ? "••••••••" + farmer.bank_account_number.slice(-4) : null,
      bank_ifsc_code: farmer.bank_ifsc_code || null,
      payout_kyc_status: farmer.payout_kyc_status || "UNVERIFIED",
    });
  } catch (err: unknown) {
    console.error("[payout-setup GET] Error:", err);
    const message = err instanceof Error ? err.message : "Internal server error reading payout details.";
    return apiError(message, 500);
  }
}), { route: '/api/farmer/payout-setup', method: 'GET' });

export const POST = withErrorMonitoring(withFarmerAuth(async (session, req) => {
  try {
    const ip = getClientIP(req as any);
    const isLimited = await checkRateLimit(ip, "farmer_payout_post", 10, 60 * 1000);
    if (isLimited) {
      return apiError("Rate limit exceeded.", 429);
    }

    const body = (await req.json()) as PayoutSetupRequest;

    // Validate UPI ID format if provided
    if (body.payout_upi_id && !/^[\w.-]+@[\w.-]+$/.test(body.payout_upi_id)) {
      return apiError("Invalid UPI VPA format.", 400);
    }

    // Validate IFSC Code format if provided
    if (body.bank_ifsc_code && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(body.bank_ifsc_code)) {
      return apiError("Invalid IFSC code format.", 400);
    }

    const supabase = getSupabaseServerAdmin();
    
    // Domain: Payout UPI Requires KYC Verified
    const { data: farmerCheck } = await supabase.from("farmers").select("kyc_status, phone").eq("id", session.userId).single();
    if (!farmerCheck || farmerCheck.kyc_status !== 'verified') {
        return apiError("KYC must be verified before configuring payout methods.", 403);
    }
    const updatePayload: Record<string, unknown> = {
      payout_kyc_status: "VERIFIED",
      updated_at: new Date().toISOString(),
    };

    if (body.payout_upi_id !== undefined) {
        if (farmerCheck.phone) {
          await sendWhatsAppAlert(farmerCheck.phone, "SECURITY ALERT: Your Jayeon OS payout UPI ID change has been initiated. If you did not request this, contact support immediately.");
        }
        updatePayload.payout_upi_pending = body.payout_upi_id;
        updatePayload.payout_upi_change_requested_at = new Date().toISOString();
    }
    if (body.bank_account_number !== undefined) updatePayload.bank_account_number = body.bank_account_number;
    if (body.bank_ifsc_code !== undefined) updatePayload.bank_ifsc_code = body.bank_ifsc_code;

    const { data: updated, error } = await supabase
      .from("farmers")
      .update(updatePayload)
      .eq("id", session.userId)
      .select("id, payout_upi_id, bank_ifsc_code, payout_kyc_status, payout_upi_pending, payout_upi_change_requested_at")
      .single();

    if (error) {
      return apiError(error.message, 500);
    }

    return apiSuccess({
      message: body.payout_upi_id 
        ? "UPI change staged. It will be activated after 24 hours for security."
        : "Farmer payout receiving options successfully updated.",
      payout: updated,
    });
  } catch (err: unknown) {
    console.error("[payout-setup POST] Error:", err);
    const message = err instanceof Error ? err.message : "Internal server error updating payout details.";
    return apiError(message, 500);
  }
}), { route: '/api/farmer/payout-setup', method: 'POST' });

