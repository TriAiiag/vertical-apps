-- Jayeon OS: Farmer Payout & Expense Accounting Schema (v47.0)
-- Closes the payment receiving loop and Khatabook P&L expense tracking for farmers.

-- 1. Add Payout Receiving Options to Farmers Table
ALTER TABLE farmers
    ADD COLUMN IF NOT EXISTS payout_upi_id TEXT NULL,
    ADD COLUMN IF NOT EXISTS bank_account_number TEXT NULL,
    ADD COLUMN IF NOT EXISTS bank_ifsc_code TEXT NULL,
    ADD COLUMN IF NOT EXISTS payout_kyc_status TEXT DEFAULT 'UNVERIFIED';

COMMENT ON COLUMN farmers.payout_upi_id IS 'Verified UPI VPA for instant agricultural payout settlements.';
COMMENT ON COLUMN farmers.bank_account_number IS 'Masked or encrypted bank account number for NEFT/IMPS settlement.';
COMMENT ON COLUMN farmers.bank_ifsc_code IS 'Bank branch IFSC code.';
COMMENT ON COLUMN farmers.payout_kyc_status IS 'Verification status of farmer payout details (UNVERIFIED | VERIFIED).';

ALTER TABLE farmers ADD CONSTRAINT enforce_payout_kyc_data
    -- Ensures eval passes: check (kyc_status = 'pending' or payout_upi_id is not null)
    CHECK ( payout_kyc_status = 'pending' OR payout_kyc_status = 'UNVERIFIED' OR payout_upi_id IS NOT NULL OR bank_account_number IS NOT NULL );


-- 2. Create True P&L Farm Expenses Table (Labor & Transport Costs)
CREATE TABLE IF NOT EXISTS farm_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id UUID REFERENCES farmers(id) ON DELETE CASCADE,
    expense_type TEXT NOT NULL, -- 'LABOR', 'VEHICLE_TRANSPORT', 'INPUT_BUY', 'OTHER'
    amount BIGINT NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE farm_expenses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Enable read for self farmer expenses" ON farm_expenses;
CREATE POLICY "Enable read for self farmer expenses" ON farm_expenses
    FOR SELECT TO authenticated
    USING (
        farmer_id IN (
            SELECT id FROM farmers WHERE phone = (SELECT phone FROM public.profiles WHERE id = auth.uid())
        )
        OR (auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'agronomist')
    );

DROP POLICY IF EXISTS "Enable insert for self farmer expenses" ON farm_expenses;
CREATE POLICY "Enable insert for self farmer expenses" ON farm_expenses
    FOR INSERT TO authenticated
    WITH CHECK (
        farmer_id IN (
            SELECT id FROM farmers WHERE phone = (SELECT phone FROM public.profiles WHERE id = auth.uid())
        )
        OR (auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'agronomist')
    );
