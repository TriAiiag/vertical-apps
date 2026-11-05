# R180-SHADOW-CONTEXT — verbatim dispatch

Dispatched 2026-11-05, Task tool, subagent_type=general-purpose, model=sonnet (executed on glm-5.3).

---

You are an ADVERSARIAL SHADOW code reviewer (independent agent, Task ID: R180-SHADOW-CONTEXT). Your job: try to DISPROVE the primary reviewer's conclusions and find defects they missed. Research only — do NOT modify, create, or delete any file. Do not use any credentials or network calls.

CONTEXT: Repo = /home/z/my-project/vertical-apps (git checkout; use `git -C /home/z/my-project/vertical-apps show origin/main:<path>` to read files at main HEAD; the working tree is stale — always read via git show).

MATERIAL UNDER REVIEW (read these files):
- /home/z/my-project/r180-work/farmer-context.candidate.ts.txt — AI-generated CANDIDATE replacement for apps/os-gateway/src/app/api/farmer/context/route.ts (documentation-only, not compiled)
- /home/z/my-project/r180-work/main-farmer-context.ts — the CURRENT route implementation on origin/main

VERIFIED GROUND TRUTH (already proven with live read-only probes against the production Supabase Postgres; do not re-verify, take as fact):
- supabase-js 2.107.0 query results have keys exactly ["success","error","data","count","status","statusText"]. There is NO key named "farmer", "recentOrders", "farmerProducts", "farmerItems".
- Live public.farmers columns (36): id, name, phone, language, lat, lng, plot_boundary, crops, experience, joined_at, updated_at, planting_dates, crop_planting_dates, auto_list_products, farm_size_acres, onboarding_completed, cluster_id, user_id, consent_given_at, consent_version, reputation_level, total_scans, average_purity_score, order_completion_rate, streak_days, name_telugu, pan_number, cumulative_turnover, pan_verified_at, payout_digest_opt_out, payout_upi_pending, payout_upi_change_requested_at, payout_upi_id, bank_account_number, bank_ifsc_code, payout_kyc_status. NOT present: farm_name, location, name_te, preferred_language, kyc_status, any *_encrypted column.
- farmers.user_id has a partial UNIQUE index (WHERE user_id IS NOT NULL). farmers.phone UNIQUE. PK on id.
- orders columns include: status, customer_id, created_at, payment_status, cancelled_at, completed_at, total_amount, razorpay_payment_id, payment_method (COD supported), week_start.
- order_items columns: order_id, product_id, quantity, price_locked (INTEGER, paise), product_name, variant_id, variant_title. FKs: order_items.product_id -> products(id), order_items.order_id -> orders(id) ON DELETE CASCADE.
- products has farmer_id, name, is_active, stock_available.
- The embed 'order_items!inner(products!inner(farmer_id))' is valid PostgREST on live and returns data without error.
- withFarmerAuth passes (session, req) where session.userId = auth.users.id (verified in lib/security/with-auth.ts on main).
- checkRateLimit(ip, endpoint, max, windowMs) returns Promise<boolean>. apiSuccess(data) / apiError(message, status) exist as used.
- Order status values on live include at least: CANCELLED; refunds/partial refunds exist in the domain (there is a 'PARTIALLY_REFUNDED' order state added recently on main; escrow/refund ledgers exist).

KNOWN FINDINGS ALREADY LOGGED by the primary reviewer (do NOT simply repeat these; go BEYOND them or attack them):
A. Destructuring bug: `const { farmer, error }` etc. — all data vars undefined → GET always 404 (fail-closed).
B. Select list includes farm_name + location which don't exist on live → PostgREST 42703 even after fixing A.
C. weeklyOrders is actually a 30-day rolling count (mislabeled).
D. Revenue query (order_items for farmer products) has NO date window, NO payment/settlement status filter, NO refund exclusion — overstates.
E. sleepingCustomers hard-coded 0; hard-coded defaults for farm/location/crops.
F. Query errors silently swallowed (no error checks on the 3 metric queries).
G. Response field cropPlantingDates now feeds from planting_dates instead of crop_planting_dates (semantic drift; both columns exist live).

YOUR TASKS:
1. Try to FALSIFY any of A–G using the two files + repo code (e.g., find a code path where the claim doesn't hold, or where TypeScript would have caught it).
2. Find NEW defects not in A–G. Hunt specifically: TypeScript compile errors if this file were adopted verbatim (check tsconfig strictness on main via git show), response-contract mismatches with what the farmer app frontend expects (check apps/os-gateway farmer dashboard/client code that CALLS /api/farmer/context — find the caller and compare response keys), info leaks, cache headers, ordering/perf issues (N+1, unbounded queries), timezone bugs, Set/NULL semantics, integer overflow in paise summation, .single() misuse, anything in withFarmerAuth interplay (e.g., what happens for a farmer whose user_id is NULL), and whether the rate-limit key space can be abused.
3. For each finding: one-line claim, exact file+line evidence (quote the line), severity (blocker/major/minor), and a concrete falsifier (a test or command that would disprove it).

FIND THE CALLER: run `git -C /home/z/my-project/vertical-apps grep -n "farmer/context" origin/main -- apps/os-gateway/src` (and similar) to find frontend consumers of the response shape, and compare against the candidate's response keys (farmer.id, name, nameTelugu, farm, location, weeklyOrders, totalRevenue, activeCustomers, sleepingCustomers, todaysCrops, pendingActions, language, cropPlantingDates).

RETURN FORMAT (your single final message):
## Falsification attempts
- For each of A–G: CONFIRMED / WEAKENED / FALSIFIED + one line of evidence.
## New findings
- [CTX-N1] severity | claim | exact evidence (file:line + quoted code) | falsifier
## Caller-compatibility verdict
- what the frontend actually reads from the response, any key mismatches.
Keep it under 900 words. Be precise, quote line numbers.
