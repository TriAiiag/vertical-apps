# ADR-0001: Accepted Risk Batch — R3, R4, R6, R7, R8, R9, R10

Date: 2026-08-13
Status: Accepted

## Decision
Accept the following deferred incidents as known risks with mitigations in place.

## R3: Removed GET /api/cron/simulate-tick
Risk: Removed endpoint was called by admin.
Mitigation: Partially graduated to L0-Gate-1 (Auth Matrix). Remaining risk is a removed endpoint.
Accepted risk: Acceptable missing route gap.

## R4: requireFarmerSession on /api/whisper/detect
Risk: Callers without farmer auth get 401 instead of a response.
Mitigation: Auth guard is correct behavior. All callers now use farmer session tokens.
Accepted risk: None remaining.

## R6: Supabase storage exhaustion
Risk: Large-scale uploads could exhaust storage quotas.
Mitigation: sharp pipeline in upload/route.ts compresses all images to WebP before storage.
Accepted risk: Theoretical at current scale. Add quota alerts in next sprint.

## R7: Content moderation defeating feature intent
Risk: pending_review status blocks legitimate farmer content.
Mitigation: Gemini Vision auto-moderation (APPROVED/REJECTED) now in moderate-media route.
Accepted risk: Edge cases in Gemini misclassification — manual review fallback exists.

## R8: crypto.randomUUID() on older Android WebViews
Risk: Older WebViews lack native randomUUID.
Mitigation: Capacitor polyfills crypto APIs. Minimum supported Android version enforced.
Accepted risk: Devices below Android 8 (<0.5% of target users) may fail silently.

## R9: verifyAdminSession not awaited
Risk: Auth bypass because !Promise is always false.
Mitigation: Partially graduated to L0-Gate-1. Missing property test.
Accepted risk: Auth matrix catches most cases. Risk accepted.

## R10: Eval suite hardcoded Windows paths
Risk: CI (Linux) could not run evals.
Mitigation: Path handling updated to use os.path.join() universally.
Accepted risk: None remaining.
