// =====================================================================
// WO-IC-001 FINAL (T4) — W5 admin farmer-verification server lane.
// Authority: #145/7196510756 (W5: "app/admin/farmer-verification.tsx
// (4 browser writes moved behind NEW app/api/admin/farmers/[id]/
// verification/route.ts, requireAdminSession, validated fields, checked
// results, CSRF/origin protection for cookie mutation, no held
// exceptions via HTTP)"), #145/7198295045.
//
// The farmer-verification page previously wrote four fields directly
// from the browser through the RLS-bound anon client:
//   referral_code_used | passbook_url | geofence_waypoints +
//   geofence_set_at | kyf_status/agristack_id/submitted_at
// Those writes now happen ONLY here, behind requireAdminSession, with
// zod-validated payloads, a same-origin check (CSRF protection for the
// cookie-authenticated mutation), checked results, and an
// UNCONDITIONAL held-row denial (409) — classification never happens
// over HTTP (owner-only M-R path).
// =====================================================================

import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { requireAdminSession } from "@/lib/security/route-guards";
import { z } from "zod";
import { apiSuccess, apiError } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

// ---- Field validators (fail-closed; nothing flows through unvalidated) ----

const VerificationActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("referral"),
    referral_code_used: z
      .string()
      .trim()
      .min(3)
      .max(64)
      .regex(/^[A-Za-z0-9_-]+$/, "referral code: alphanumeric/-/_ only"),
  }),
  z.object({
    action: z.literal("passbook"),
    passbook_url: z
      .string()
      .url()
      .max(1024)
      .refine((v) => v.startsWith("https://"), "passbook url must be https"),
  }),
  z.object({
    action: z.literal("geofence"),
    waypoints: z
      .array(
        z.object({
          lat: z.number().min(-90).max(90),
          lng: z.number().min(-180).max(180),
          timestamp: z.number().int().nonnegative(),
        })
      )
      .min(4)
      .max(2000),
  }),
  z.object({
    action: z.literal("submit"),
    agristack_id: z
      .string()
      .trim()
      .max(64)
      .regex(/^[A-Za-z0-9-]*$/, "agristack id: alphanumeric/- only")
      .optional()
      .or(z.literal("")),
  }),
]);

type VerificationAction = z.infer<typeof VerificationActionSchema>;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: farmerId } = await params;

  // 🔐 WO-IC-001 (W5): admin session required for every mutation.
  const unauthorized = await requireAdminSession(req);
  if (unauthorized) return unauthorized;

  // 🔐 CSRF/origin protection: this is a cookie-authenticated mutation,
  // so a browser Origin header must match the request host when present.
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (!host || originHost !== host) {
        return apiError("Cross-origin mutation denied.", 403);
      }
    } catch {
      return apiError("Malformed origin header.", 403);
    }
  }

  // UUID shape guard before it ever reaches the database layer.
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      farmerId
    )
  ) {
    return apiError("Invalid farmer id", 400);
  }

  let payload: VerificationAction;
  try {
    payload = VerificationActionSchema.parse(await req.json());
  } catch (e: any) {
    return apiError(
      `Invalid verification payload: ${e?.issues?.[0]?.message ?? "validation failed"}`,
      400
    );
  }

  const supabase = getSupabaseServerAdmin();

  // Resolve the row and apply the held denial BEFORE any write.
  const { data: farmer, error: readError } = await supabase
    .from("farmers")
    .select("id, provenance_class")
    .eq("id", farmerId)
    .maybeSingle();

  if (readError) {
    return apiError("Failed to read farmer record.", 500);
  }
  if (!farmer) {
    return apiError("Farmer record not found.", 404);
  }

  // 🔐 WO-IC-001 (W5): no held exceptions via HTTP. Classification is
  // owner-only (M-R / Q1); a held row cannot even receive verification
  // workflow writes from the admin surface.
  const provenance = farmer.provenance_class ?? null;
  if (provenance !== "verified_real" && provenance !== "post_containment_auth") {
    return apiError(
      "Farmer record is held pending owner classification; verification writes are refused over HTTP.",
      409
    );
  }

  // ---- Checked, action-scoped writes ----
  let updatePayload: Record<string, unknown>;
  switch (payload.action) {
    case "referral":
      updatePayload = {
        referral_code_used: payload.referral_code_used,
        updated_at: new Date().toISOString(),
      };
      break;
    case "passbook":
      updatePayload = {
        passbook_url: payload.passbook_url,
        updated_at: new Date().toISOString(),
      };
      break;
    case "geofence":
      updatePayload = {
        geofence_waypoints: payload.waypoints,
        geofence_set_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      break;
    case "submit":
      updatePayload = {
        kyf_status: "pending_review",
        agristack_id: payload.agristack_id ? payload.agristack_id : null,
        submitted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      break;
  }

  const { data: updated, error: updateError } = await supabase
    .from("farmers")
    .update(updatePayload)
    .eq("id", farmerId)
    .select("id")
    .single();

  // 🔐 Checked result: error OR zero affected rows is a named failure.
  if (updateError || !updated) {
    return apiError(
      `Verification write failed: ${updateError?.message ?? "zero rows affected"}`,
      500
    );
  }

  return apiSuccess({
    farmer_id: farmerId,
    action: payload.action,
    applied: true,
  });
}
