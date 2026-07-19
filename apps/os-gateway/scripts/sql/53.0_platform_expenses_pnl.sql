-- Jayeon OS: Platform Expenses & Daily P&L Accounting Schema (v53.0)
-- Stores brother/platform daily operating expenses (fuel, procurement, packaging, etc.)

CREATE TABLE IF NOT EXISTS platform_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category TEXT NOT NULL CHECK (category IN ('PROCUREMENT', 'FUEL', 'PACKAGING', 'OTHER')),
    amount BIGINT NOT NULL CHECK (amount > 0 AND amount < 10000000), -- amount in INR (integer > 0)
    description TEXT,
    expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by TEXT -- admin session/user identity
);

CREATE INDEX IF NOT EXISTS idx_platform_expenses_date ON platform_expenses(expense_date);
CREATE INDEX IF NOT EXISTS idx_platform_expenses_category ON platform_expenses(category);

ALTER TABLE platform_expenses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Enable read for admin on platform_expenses" ON platform_expenses;
CREATE POLICY "Enable read for admin on platform_expenses" ON platform_expenses
    FOR SELECT TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin'));

DROP POLICY IF EXISTS "Enable insert for admin on platform_expenses" ON platform_expenses;
CREATE POLICY "Enable insert for admin on platform_expenses" ON platform_expenses
    FOR INSERT TO authenticated
    WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin'));

DROP POLICY IF EXISTS "Enable delete for admin on platform_expenses" ON platform_expenses;
CREATE POLICY "Enable delete for admin on platform_expenses" ON platform_expenses
    FOR DELETE TO authenticated
    USING ((auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin'));
