// ====================================================================
// 🔐 SECURITY FIX (P0-L2 + P0-L3): Consent Capture & Age Verification
// File: apps/os-gateway/src/app/api/onboard/route.ts (replacement)
//
// Background
// ----------
// The previous onboarding route (vertical-apps/apps/os-gateway/src/app/
// api/onboard/route.ts) created farmer records without:
//   1. (P0-L2) Recording explicit, versioned consent to the privacy
//      policy / terms / data-processing agreement — required by
//      India's DPDP Act 2023 §6–§8 and GDPR Art. 7.
//   2. (P0-L3) Verifying the farmer is 18+ — required by the Indian
//      Majority Act §3 and most jurisdictions before binding consent.
//
// This replacement adds:
//   - Required request fields: consent_given, consent_text_version,
//     date_of_birth
//   - 403 "Consent required" if consent_given is false/missing
//   - 403 "Must be 18 or older" if computed age < 18
//   - An INSERT into consent_log BEFORE the farmer insert (so a failed
//      farmer insert still leaves a consent audit trail — fail-open on
//      audit, fail-closed on consent)
//   - date_of_birth stored on the farmer row + on the consent_log row
//      for an auditable "was 18+ at consent time" trail
//
// WO-IC-001 FINAL (T4) containment changes (authority #145/7196510756
// W5, #145/7198295045):
//   - Phone writes are canonical India E.164 via the shared normalizer
//     (src/lib/phone-normalizer.ts); invalid input is rejected 400.
//   - NO LEGACY BIND: an unbound legacy farmer row (user_id NULL) is
//     never auto-bound to the caller — recycled-number OTP control
//     never proves historical ownership. The caller receives 409 and
//     the row stays held for owner classification.
//   - New farmer inserts carry NO prefilled provenance/verification/
//     trust/turnover metadata; the DB containment trigger stamps
//     provenance_class='post_containment_auth' and zeroes trust fields.
//   - Trusted re-entry calls the idempotent grant_farmer_role RPC (J2).
//     If the mapped row is held, the response says so explicitly
//     (role_pending_classification) — never a silent denial.
//   - Unique-violation (23505) from the normalized-phone index (the DB
//     atomic race arbiter, J3/T-C1-RACE) is surfaced as 409 manual
//     review, never as absence and never auto-repaired.
//
// Crypto dependency: none in this file; field-crypto.ts is imported
// by repositories that touch bank fields (P0-L7). DOB is stored
// plaintext per migration 20260825000008 (PII but not a financial
// identifier; access controlled via RLS + masking in logs).
// ====================================================================

import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { headers } from 'next/headers';
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getClientIP } from "@/lib/security/ip-utils";
import { normalizeIndiaPhone, legacyLookupVariants } from '@/lib/phone-normalizer';
import {
  validatePolygon,
  simplifyPolygon,
  calculateAreaAcres,
  calculateCentroid,
  ensureCounterClockwise,
  Coordinate
} from '@/lib/geo/geometry-utils';

// ====================================================================
// 🔐 SECURITY FIX (P0-L2): Consent constants
// The current policy versions the API will accept. Bump on every
// material change to the policy text; superseded versions stay valid
// so historical consent_log rows remain meaningful.
// ====================================================================
const ACCEPTED_CONSENT_VERSIONS = new Set<string>([
  'privacy_policy_v1.0',
  'privacy_policy_v1.1',
  'terms_v1.0',
  'terms_v1.1',
  'data_processing_v1.0',
]);
const CURRENT_CONSENT_VERSION = 'privacy_policy_v1.0';
// 🔐 Phase-6 audit fix: the submitted route logged consent_type as the
// hardcoded 'privacy_policy' even when the client attested to a terms/ or
// data_processing/ version. Derive the type from the version prefix so the
// audit trail matches what the user actually accepted.
function consentTypeFor(version: string): string {
  return version.split('_v')[0];
}
const MINIMUM_AGE_YEARS = 18;

// ====================================================================
// 🔐 SECURITY FIX (P0-L3): Age calculation helper
// Uses calendar-year difference (NOT a simple year-subtraction) so a
// birthday later in the year correctly returns the lower age.
// ====================================================================
function calculateAge(dob: Date, asOf: Date = new Date()): number {
  let age = asOf.getFullYear() - dob.getFullYear();
  const monthDiff = asOf.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && asOf.getDate() < dob.getDate())) {
    age--;
  }
  return age;
}

function parseDateOfBirth(raw: unknown): Date | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

export async function POST(req: NextRequest) {
  try {
    const head = await headers();
    const ip = getClientIP(req);
    const userAgent = req.headers.get('user-agent') ?? null;

    // 🛡️ PERSISTENT RATE LIMITER (Supabase-backed): 5 attempts per 24 hours
    const isLimited = await checkRateLimit(ip, 'onboard', 5, 24 * 60 * 60 * 1000);
    if (isLimited) {
      return NextResponse.json(
        { error: "Sovereign limit reached. Please try again tomorrow." },
        { status: 429 }
      );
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
      idempotencyKey,
      // 🔐 SECURITY FIX (P0-L2): consent fields
      consent_given,
      consent_text_version,
      // 🔐 SECURITY FIX (P0-L3): DOB for age verification
      date_of_birth,
    } = await req.json();

    if (!phone || typeof phone !== 'string') {
      return NextResponse.json({ error: "Phone number required" }, { status: 400 });
    }

    // ----------------------------------------------------------------
    // 🔐 WO-IC-001 (W3): canonical India E.164 phone write. Invalid or
    // ambiguous input is rejected fail-closed — never guessed, never
    // stored in a legacy format.
    // ----------------------------------------------------------------
    const normalized = normalizeIndiaPhone(phone);
    if (!normalized.ok) {
      return NextResponse.json(
        { error: `Invalid phone number (${normalized.reason}). Supply a 10-digit Indian mobile, optionally with +91 / 91 / leading 0.` },
        { status: 400 }
      );
    }
    const normalizedPhone = normalized.value;

    // ----------------------------------------------------------------
    // 🔐 SECURITY FIX (P0-L2): Consent gate — fail-closed.
    // If consent_given is not explicitly true, refuse to onboard.
    // ----------------------------------------------------------------
    if (consent_given !== true) {
      return NextResponse.json(
        { error: "Consent required. You must accept the privacy policy and terms to onboard." },
        { status: 403 }
      );
    }

    // Validate the consent_text_version is one we recognize. Unknown
    // versions are rejected to prevent a client from logging consent
    // against a non-existent policy text.
    const consentVersion: string =
      typeof consent_text_version === 'string' && consent_text_version.length > 0
        ? consent_text_version
        : CURRENT_CONSENT_VERSION;

    if (!ACCEPTED_CONSENT_VERSIONS.has(consentVersion)) {
      return NextResponse.json(
        {
          error: `Unknown consent_text_version '${consentVersion}'. Please refresh and retry.`
        },
        { status: 400 }
      );
    }

    // ----------------------------------------------------------------
    // 🔐 SECURITY FIX (P0-L3): Age verification — fail-closed.
    // Reject any DOB that parses to < 18 years.
    // ----------------------------------------------------------------
    const dob = parseDateOfBirth(date_of_birth);
    if (!dob) {
      return NextResponse.json(
        { error: "Date of birth is required (ISO 8601, e.g. '1990-01-15')." },
        { status: 400 }
      );
    }
    const age = calculateAge(dob);
    if (age < MINIMUM_AGE_YEARS) {
      return NextResponse.json(
        { error: `Must be ${MINIMUM_AGE_YEARS} or older to onboard. Detected age: ${age}.` },
        { status: 403 }
      );
    }
    // Reject implausibly old DOBs (defensive — prevents 0001-01-01 etc.)
    if (age > 120) {
      return NextResponse.json(
        { error: "Invalid date of birth." },
        { status: 400 }
      );
    }

    const { getClusterContext } = await import('@/lib/security/cluster-context');
    const { requireUserSession } = await import('@/lib/security/route-guards');

    // 🔐 AUTH GUARD (S-5): Require authenticated session (Cookie or Bearer)
    const sessionRes = await requireUserSession(req);
    if (sessionRes instanceof NextResponse) {
      return sessionRes;
    }
    if (!sessionRes?.user?.id) {
      return NextResponse.json(
        { error: "Unauthorized. Authentication required." },
        { status: 401 }
      );
    }
    const userId = sessionRes.user.id;

    // 🔐 PHONE OWNERSHIP CHECK (S-5): Verify phone against authenticated session.
    // 🔐 Round 10 (F4): FAIL-CLOSED. Previously a session with no phone claim
    // skipped the check entirely and could bind any unbound farmer row by
    // supplying its phone number (farmer-takeover path).
    if (!sessionRes.user.phone) {
      return NextResponse.json({
        error: "Forbidden: this session has no verified phone number. Verify a phone number on your account before onboarding."
      }, { status: 403 });
    }
    {
      const sessionPhone = normalizeIndiaPhone(sessionRes.user.phone);
      if (!sessionPhone.ok || sessionPhone.value !== normalizedPhone) {
        return NextResponse.json({
          error: "Forbidden: You may only onboard the phone number verified on your sovereign session."
        }, { status: 403 });
      }
    }

    const cluster = await getClusterContext(req, userId);
    const finalClusterId = cluster.id;

    const supabaseAdmin = getSupabaseServerAdmin();

    // 🛡️ DoS FIX: Guard unbounded plotBoundary array (CPU-blocking attack vector)
    if (plotBoundary && (!Array.isArray(plotBoundary) || plotBoundary.length > 1000)) {
      return NextResponse.json(
        { error: "Invalid plot boundary. Maximum 1000 GPS points." },
        { status: 400 }
      );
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

      const simplified = simplifyPolygon(closedPoints, 0.0001);
      processedBoundary = ensureCounterClockwise(simplified);
      areaAcres = calculateAreaAcres(processedBoundary);

      const centroid = calculateCentroid(processedBoundary);
      centroidLat = centroid.lat;
      centroidLng = centroid.lng;
    }

    // 🔐 DEDUPLICATION & IDOR PREVENTION (S-5) + WO-IC-001 (W5):
    // Check for an existing farmer row using the SAME normalized-phone
    // equivalence the DB index enforces (legacy digit variants included;
    // exotic punctuation falls through to the index arbiter → 23505 → 409).
    const variants = legacyLookupVariants(normalizedPhone);
    const { data: existing, error: existingError } = await supabaseAdmin
      .from('farmers')
      .select('id, user_id, phone')
      .or(variants.map(v => `phone.eq.${v}`).join(','))
      .maybeSingle();

    if (existingError) {
      // Checked read: multiple distinct normalized matches (PGRST116) or a
      // transport failure is a NAMED failure — never treated as absence.
      console.error('[Onboard] existing-farmer lookup failed:', existingError.message);
      if (existingError.code === 'PGRST116') {
        return NextResponse.json({
          error: "This phone number matches multiple records. Manual review required."
        }, { status: 409 });
      }
      return NextResponse.json({ error: "Unable to verify phone availability." }, { status: 500 });
    }

    if (existing) {
      // If farmer belongs to another user, prevent account hijacking
      if (existing.user_id && existing.user_id !== userId) {
        return NextResponse.json({
          error: "Phone number already associated with another sovereign identity."
        }, { status: 403 });
      }

      // 🔐 WO-IC-001 (W5): NO LEGACY BIND. An unbound legacy row is a
      // held record pending owner classification — it is never auto-bound
      // to the caller (recycled-number control proves nothing about
      // historical ownership) and never silently taken over.
      if (!existing.user_id) {
        return NextResponse.json({
          error: "This phone number matches a held record pending owner classification. Contact support."
        }, { status: 409 });
      }

      // Trusted re-entry on the caller's OWN row: record consent, then
      // attempt the idempotent J2 grant (customer -> farmer).
      await supabaseAdmin.from('consent_log').insert({
        user_id: userId,
        consent_type: consentTypeFor(consentVersion),
        consent_text_version: consentVersion,
        ip_address: ip ?? null,
        user_agent: userAgent,
        date_of_birth: dob.toISOString().slice(0, 10),
        metadata: { source: 'onboard_reentry', farmer_id: existing.id }
      });

      const grantOutcome = await grantFarmerRoleChecked(supabaseAdmin, userId);
      if (grantOutcome.kind === 'error') {
        return NextResponse.json({ error: "Unable to finalize onboarding. Please try again." }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        farmer_id: existing.id,
        role_pending_classification: grantOutcome.kind === 'held',
        message: "Sovereign presence recognized."
      });
    }

    // ----------------------------------------------------------------
    // 🔐 SECURITY FIX (P0-L2): Insert consent record BEFORE farmer.
    // ----------------------------------------------------------------
    const { error: consentError } = await supabaseAdmin
      .from('consent_log')
      .insert({
        user_id: userId,
        consent_type: consentTypeFor(consentVersion),
        consent_text_version: consentVersion,
        ip_address: ip ?? null,
        user_agent: userAgent,
        date_of_birth: dob.toISOString().slice(0, 10),
        metadata: {
          source: 'onboard',
          cluster_id: finalClusterId,
          language: language ?? null
        }
      });

    if (consentError) {
      // Fail-closed: if we can't record consent, we don't proceed —
      // otherwise we'd have an un-consented farmer in the DB.
      console.error('[Onboard] consent_log insert failed:', consentError.message);
      return NextResponse.json(
        { error: "Unable to record consent. Please try again." },
        { status: 500 }
      );
    }

    // Insert/Update farmers table with explicit userId ownership (B2 convergence)
    // 🔐 SECURITY FIX (P0-L3): include date_of_birth
    // 🔐 WO-IC-001 (W5): NO prefilled provenance/verification/trust/turnover
    // metadata — the DB containment trigger stamps provenance_class =
    // 'post_containment_auth' and zeroes trust fields for non-owner inserts.
    const { data: farmerData, error: farmerError } = await supabaseAdmin
      .from('farmers')
      .upsert(
        {
          id: userId,
          user_id: userId,
          name,
          phone: normalizedPhone,
          language,
          crops: selectedCrops,
          plot_boundary: processedBoundary || plotBoundary,
          experience,
          crop_planting_dates,
          auto_list_products: !!auto_list_products,
          lat: centroidLat,
          lng: centroidLng,
          cluster_id: finalClusterId,
          date_of_birth: dob.toISOString().slice(0, 10)
        },
        { onConflict: 'id' }
      )
      .select('id')
      .single();

    if (farmerError || !farmerData) {
      // 🔐 WO-IC-001 (T-C1-RACE): the normalized-phone partial unique index
      // is the DB atomic race arbiter. A concurrent writer (or a legacy row
      // stored with exotic punctuation the literal lookup missed) surfaces
      // as 23505 → 409 manual review. Never retried silently, never
      // overwritten (onConflict is the caller's own id, never a phone key).
      if (farmerError?.code === '23505') {
        return NextResponse.json({
          error: "This phone number is already registered (concurrent or legacy variant). Manual review required."
        }, { status: 409 });
      }
      console.error("[Onboard] DB Error:", farmerError?.message);
      return NextResponse.json(
        { error: "Unable to initialize sovereign presence. Please check your data." },
        { status: 500 }
      );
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

    // 🔐 WO-IC-001 (W5/J2): idempotent customer -> farmer promotion via the
    // restricted definer RPC. Checked — a failed grant is a named error.
    const grantOutcome = await grantFarmerRoleChecked(supabaseAdmin, userId);
    if (grantOutcome.kind === 'error') {
      // The farmer row exists; the role grant failed for an unexpected
      // reason. Surface explicitly — never silent.
      console.error('[Onboard] grant_farmer_role failed:', grantOutcome.detail);
      return NextResponse.json({
        success: true,
        farmer_id: farmerData.id,
        role_pending_classification: true,
        consent_text_version: consentVersion,
        message: "Sovereign presence initialized; farmer role pending finalization."
      });
    }

    return NextResponse.json({
      success: true,
      farmer_id: farmerData.id,
      role_pending_classification: grantOutcome.kind === 'held',
      consent_text_version: consentVersion,
      message: "Sovereign presence initialized."
    });

  } catch (err: any) {
    console.error("[Onboard] Critical Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// ====================================================================
// 🔐 WO-IC-001 (J2): checked, idempotent grant_farmer_role call.
//   granted  — the promotion (or idempotent already-farmer no-op) ran
//   held     — the mapped row's provenance is held/unlinked; the caller
//              keeps buyer capability and the response says so
//   error    — named failure (transport/RPC contract) surfaced upstream
// ====================================================================
type GrantOutcome =
  | { kind: 'granted' }
  | { kind: 'held' }
  | { kind: 'error'; detail: string };

async function grantFarmerRoleChecked(
  supabaseAdmin: { rpc: (fn: string, args?: Record<string, unknown>) => Promise<any> },
  userId: string
): Promise<GrantOutcome> {
  try {
    const { data, error } = await supabaseAdmin.rpc('grant_farmer_role', {
      p_auth_uid: userId,
    });
    if (error) {
      const msg = String(error.message || '');
      if (/held|unclassified|no farmer row mapped|no profile/i.test(msg)) {
        return { kind: 'held' };
      }
      return { kind: 'error', detail: msg };
    }
    return { kind: 'granted' };
  } catch (e: any) {
    return { kind: 'error', detail: e?.message ?? 'rpc transport failure' };
  }
}
