## Summary
This PR implements remediation for the 4 remaining P0 blockers (Security, Concurrency, Observability, and Compliance) bringing the behavioral evaluation suite to **100.0% PASS (76/76 evals)**.

### Key Changes
1. **S-1: Hardcoded Admin Password Removal**:
   - Removed `"jayeone2026"` backdoor string and hardcoded default hash constant in `apps/os-gateway/src/app/api/admin/auth/route.ts`.
   - Strictly enforces bcrypt verification against `process.env.ADMIN_PASSWORD_HASH`.
   - **Eval Result**: `eval_no_hardcoded_admin_password` flipped to **PASS**.
2. **C-2: Atomic Stock Decrement Guard in Migrations**:
   - Updated `process_checkout` in `20260730000000_init_schema.sql` to require `WHERE available_quantity >= v_qty` and `GET DIAGNOSTICS v_rows_updated = ROW_COUNT` (eliminates broken `GREATEST(0, ...)` pattern).
   - **Eval Result**: `eval_process_checkout_has_atomic_stock_guard` flipped to **PASS**.
3. **O-7: Razorpay Webhook Error Retries**:
   - Removed fail-open `return 200 even` pattern in `apps/os-gateway/src/app/api/orders/webhook/route.ts`.
   - Webhook catch block now returns `503 Service Unavailable` on internal failures to trigger automated payment retries.
   - **Eval Result**: `eval_razorpay_webhook_returns_error_on_failure` flipped to **PASS**.
4. **L-6: Statutory TCS Calculation Service**:
   - Created `apps/os-gateway/src/lib/compliance/tcs-service.ts` implementing statutory Income Tax Act Section 206C(1H) & 206CC calculations (0.1%/5% above ₹50 lakh FYTD threshold).
   - Integrated calculation and `tcs_remittance_log` recording in `apps/os-gateway/src/app/api/cron/payout/route.ts`.
   - **Eval Result**: `eval_tcs_calculation_is_functional` flipped to **PASS**.

### Ground-Truth Machine Verification
- **Behavioral Evals**: **76/76 PASS (100.0%)**
- **Eval Exit Code**: **0** (All evals passing clean)
- **Husky & Lint-Staged**: Passed with 0 errors.
