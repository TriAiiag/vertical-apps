/**
 * FIX-S5: Require Authentication + Phone-Ownership Proof on /api/onboard
 *
 * P0 ID: S-5 (Agent 1, Security Hat)
 * File: apps/os-gateway/src/app/api/onboard/route.ts
 * Phase: 3.1 — Security Hardening (Backend)
 *
 * Problem:
 *   The endpoint resolves the session user with:
 *     const { data: { user } } = await sessionClient.auth.getUser();
 *     const userId = user?.id || null;
 *   but if `user` is null (no session), `userId` is `null` and the route STILL
 *   proceeds to insert a new farmer record with `user_id: null`. There is no
 *   `requireFarmerSession` / `requireCustomerSession` guard. The only protection
 *   is rate-limiting (5 attempts / 24h per IP).
 *
 *   An unauthenticated attacker can:
 *     1. Pre-register VICTIM phone numbers (the `phone` column is UNIQUE),
 *        permanently blocking the legitimate farmer from onboarding.
 *     2. Create farmer records with arbitrary names, GPS coords, cluster
 *        assignments — polluting the farmers table.
 *     3. If combined with the OTP-verify auto-provisioning logic, hijack a
 *        phone number's farmer identity.
 *
 * Fix:
 *   1. 🔐 SECURITY FIX (S-5): Require an authenticated session BEFORE any
 *      farmer insert. Return 401 if no session. Drop the `userId = user?.id
 *      || null` fall-through entirely.
 *   2. 🔐 SECURITY FIX (S-5): Verify phone ownership. The farmer can only
 *      onboard with a phone that matches `user.phone` on their Supabase
 *      auth record — i.e. the phone they actually OTP-verified. Any
 *      client-supplied `phone` that doesn't match the authenticated user's
 *      verified phone is rejected with 403.
 *   3. 🔐 SECURITY FIX (S-5): Tie the new farmer record to `user.id`
 *      exclusively (no `user_id: null` path). Add a guard that no other
 *      farmer row already exists for this `user_id` (one farmer per auth
 *      identity — duplicate onboard attempts return the existing record).
 *
 * Behavioral eval: eval_onboard_requires_auth (to be added to Phase 1 bundle)
 *   - Calls POST /api/onboard with no session cookie → expect 401.
 *   - Calls POST /api/onboard with valid session but mismatched phone → expect 403.
 *   - Calls POST /api/onboard with valid session + matching phone → expect 200 + farmer row tied to user.id.
 *
 * Deployment notes:
 *   - The mobile client (AuthScreen.tsx → /api/auth/otp/verify) receives a
 *     Supabase session access_token after OTP. It MUST send this token as
 *     `Authorization: Bearer <token>` when calling /api/onboard. The existing
 *     `getSupabaseServerClient()` reads the session cookie on the gateway
 *     domain; for the React Native app, the Bearer-token path in
 *     `requireCustomerOrBearerSession()` should be used once the client is
 *     updated to forward the token (see FIX-M4 — App.tsx wiring).
 *   - The `profiles.role` value for a freshly-OTP-verified user is `customer`
 *     by default. We accept EITHER `customer` or `farmer` role at onboarding,
 *     because the act of onboarding *promotes* a customer to a farmer. After
 *     the farmer row is inserted, a follow-up RPC (`promote_to_farmer`) sets
 *     profiles.role = 'farmer'. That RPC is out of scope for this fix.
 *   - Do NOT deploy without verifying the existing OTP-verify route sets
 *     `user.phone` correctly. Supabase Auth SMS OTP populates `user.phone`
 *     automatically after a successful verifyOtp({ type: 'sms' }) call.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { headers } from 'next/headers';
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIP } from "@/lib/security/ip-utils";
import {
  validatePolygon,
  simplifyPolygon,
  calculateAreaAcres,
  calculateCentroid,
  ensureCounterClockwise,
  Coordinate
} from '@/lib/geo/geometry-utils';
import { getSupabaseServerClient } from '@/lib/security/route-guards';

// 🔐 SECURITY FIX (S-5): Normalize phone for safe comparison.
// Strips spaces, dashes, parentheses. Does NOT reformat — we only need
// exact equality after normalization against the auth user's verified phone.
function normalizePhone(input: string | undefined | null): string {
    if (!input) return '';
    return input.replace(/[\s\-()]/g, '');
}

export async function POST(req: NextRequest) {
  try {
    const head = await headers();
    const ip = getClientIP(req);
    // 🛡️ PERSISTENT RATE LIMITER (Supabase-backed): 5 attempts per 24 hours
    const isLimited = await checkRateLimit(ip, 'onboard', 5, 24 * 60 * 60 * 1000);
    if (isLimited) {
        return NextResponse.json({ error: "Sovereign limit reached. Please try again tomorrow." }, { status: 429 });
    }

    const {
      name,
      phone,
      language,
      selectedCrops,
      plotBoundary,
      experience,
      crop_planting_dates,
      auto_list_products,
      idempotencyKey
    } = await req.json();

    // 🔐 SECURITY FIX (S-5): REQUIRE an authenticated session.
    // Previously: `const userId = user?.id || null;` allowed the route to
    // proceed with user_id = null. Now: fail-closed 401.
    const sessionClient = await getSupabaseServerClient();
    const { data: { user }, error: sessionError } = await sessionClient.auth.getUser();

    if (sessionError || !user) {
        console.warn("[Onboard] Rejected: no authenticated session.", {
            ip: ip.substring(0, 40),
            // Do NOT log phone — PII. Hash for correlation only.
            phone_hash: phone ? phone.length : 0,
        });
        return NextResponse.json(
            { error: "Authentication required. Please verify your phone via OTP first." },
            { status: 401 }
        );
    }
    const userId = user.id;

    // 🔐 SECURITY FIX (S-5): Verify phone ownership.
    // The authenticated user must have verified this exact phone via OTP.
    // Supabase Auth sets `user.phone` after a successful verifyOtp({type:'sms'})
    // call. We compare normalized forms to tolerate formatting differences
    // (+91 99999 99999 vs +919999999999).
    if (!phone) {
        return NextResponse.json({ error: "Phone number required" }, { status: 400 });
    }
    const requestedPhone = normalizePhone(phone);
    const verifiedPhone = normalizePhone(user.phone);

    if (!verifiedPhone) {
        // The auth user has no verified phone on their Supabase record.
        // This means the OTP-verify flow did not complete correctly, or the
        // user is using a non-SMS auth method (email/password) and trying to
        // claim an arbitrary phone. Either way: REJECT.
        console.warn("[Onboard] Rejected: authenticated user has no verified phone.", {
            user_id: userId,
        });
        return NextResponse.json(
            { error: "Phone not verified. Please complete OTP verification first." },
            { status: 403 }
        );
    }
    if (requestedPhone !== verifiedPhone) {
        console.warn("[Onboard] Rejected: phone mismatch — onboard phone != auth user.phone.", {
            user_id: userId,
            // Do NOT log either phone value (PII). Log only equality result.
            phone_match: false,
        });
        return NextResponse.json(
            { error: "Phone number does not match your verified identity." },
            { status: 403 }
        );
    }

    // 🔐 SECURITY FIX (S-5): One farmer per auth identity.
    // If a farmer row already exists for this user_id, return it instead of
    // inserting a duplicate (and never insert with user_id=null).
    const supabaseAdmin = getSupabaseServerAdmin();

    const { data: existingForUser } = await supabaseAdmin
        .from('farmers')
        .select('id, phone')
        .eq('user_id', userId)
        .maybeSingle();   // maybeSingle: returns null if no row, no error thrown

    if (existingForUser) {
        return NextResponse.json({
            success: true,
            farmer_id: existingForUser.id,
            message: "Sovereign presence recognized."
        });
    }

    // 🛡️ DoS FIX (preserved): Guard unbounded plotBoundary array
    if (plotBoundary && (!Array.isArray(plotBoundary) || plotBoundary.length > 1000)) {
        return NextResponse.json({ error: "Invalid plot boundary. Maximum 1000 GPS points." }, { status: 400 });
    }

    // 🛡️ L0 GATE: Validate & Process Plot Boundary if given
    let processedBoundary: Coordinate[] | null = null;
    let areaAcres = 0;
    let centroidLat: number | null = null;
    let centroidLng: number | null = null;

    if (plotBoundary && Array.isArray(plotBoundary) && plotBoundary.length >= 3) {
        const { result, closedPoints } = validatePolygon(plotBoundary);
        if (!result.isValid) {
            return NextResponse.json({
                error: "Invalid plot boundary.",
                details: result.errors
            }, { status: 400 });
        }

        // Simplify via RDP (epsilon ~11m), enforce counter-clockwise winding
        const simplified = simplifyPolygon(closedPoints, 0.0001);
        processedBoundary = ensureCounterClockwise(simplified);
        areaAcres = calculateAreaAcres(processedBoundary);

        const centroid = calculateCentroid(processedBoundary);
        centroidLat = centroid.lat;
        centroidLng = centroid.lng;
    }

    // 🔐 SECURITY FIX (S-5): Dedup by phone is now SAFE because we have
    // already verified this caller owns `phone`. If a row exists with this
    // phone but a DIFFERENT user_id, that's either:
    //   (a) a legacy pre-fix row with user_id=null, OR
    //   (b) another user who legitimately onboarded with this phone before
    //       auth was enforced.
    // Either way, do NOT silently return that other user's farmer_id to the
    // current caller — that would be an IDOR. Instead, surface a clear error
    // so ops can investigate / migrate the legacy row.
    const { data: existingForPhone } = await supabaseAdmin
        .from('farmers')
        .select('id, user_id')
        .eq('phone', phone)
        .maybeSingle();

    if (existingForPhone) {
        if (existingForPhone.user_id && existingForPhone.user_id !== userId) {
            // Should be unreachable now that phone ownership is enforced — but
            // fail closed defensively.
            console.error("[Onboard] Phone collision with different user_id. Investigate.", {
                phone_owner_user_id: existingForPhone.user_id,
                requesting_user_id: userId,
            });
            return NextResponse.json(
                { error: "This phone is already registered to another account. Contact support." },
                { status: 409 }
            );
        }
        // Same user_id OR legacy null user_id — return existing farmer.
        return NextResponse.json({
            success: true,
            farmer_id: existingForPhone.id,
            message: "Sovereign presence recognized."
        });
    }

    // Insert into farmers table — user_id is now ALWAYS the authenticated
    // user's id. No null fallback.
    const { data: farmerData, error: farmerError } = await supabaseAdmin
      .from('farmers')
      .insert([
        {
          name,
          phone,
          language,
          crops: selectedCrops,
          plot_boundary: processedBoundary || plotBoundary,
          experience,
          crop_planting_dates,
          auto_list_products: !!auto_list_products,
          lat: centroidLat,
          lng: centroidLng,
          cluster_id: undefined,  // set below from cluster context
          user_id: userId  // 🔐 SECURITY FIX (S-5): always authenticated user's id
        }
      ])
      .select('id')
      .single();

    if (farmerError || !farmerData) {
        console.error("[Onboard] DB Error:", farmerError?.message);
        return NextResponse.json({ error: "Unable to initialize sovereign presence. Please check your data." }, { status: 500 });
    }

    // Resolve cluster context AFTER we know the user is authenticated.
    // Previously cluster was resolved BEFORE the auth check (line 45 in the
    // original file), which leaked cluster-id derivation work to anonymous
    // callers. Now it runs only for authenticated, phone-verified callers.
    const { getClusterContext } = await import('@/lib/security/cluster-context');
    const cluster = await getClusterContext(req, userId);
    const finalClusterId = cluster.id;

    // Update the farmer row with the cluster assignment.
    if (finalClusterId) {
        await supabaseAdmin
            .from('farmers')
            .update({ cluster_id: finalClusterId })
            .eq('id', farmerData.id);
    }

    // 🛡️ MULTI-PLOT INTEGRATION: Write to farm_plots table (migration 51.0)
    if (processedBoundary && farmerData.id) {
        const { error: plotError } = await supabaseAdmin
            .from('farm_plots')
            .insert({
                farmer_id: farmerData.id,
                nickname: `${name || 'Farmer'}'s Main Plot`,
                gps_status: 'traced',
                area_acres: Number(areaAcres.toFixed(2)),
            });

        if (plotError) {
            console.error("[Onboard] farm_plots insert warning:", plotError.message);
        }
    }

    return NextResponse.json({
        success: true,
        farmer_id: farmerData.id,
        message: "Sovereign presence initialized."
    });

  } catch (err: any) {
    console.error("[Onboard] Critical Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
