-- 44.0_db_constraints.sql
-- Jayeone OS: Database Constraints & Guards

-- 1. Enforce arbiter_status domain
ALTER TABLE products 
ADD CONSTRAINT chk_arbiter_status 
CHECK (arbiter_status IN ('SAFE','MONITOR','REJECT','PENDING','ESCALATED') OR arbiter_status IS NULL);

-- 2. Append-only wallet_ledgers
CREATE OR REPLACE FUNCTION prevent_wallet_modification()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'wallet_ledgers is append-only. No UPDATE or DELETE permitted. Attempted operation: % on row id: %', TG_OP, OLD.id;
END;
$$;

DROP TRIGGER IF EXISTS enforce_wallet_append_only ON wallet_ledgers;
CREATE TRIGGER enforce_wallet_append_only
  BEFORE UPDATE OR DELETE ON wallet_ledgers
  FOR EACH ROW EXECUTE FUNCTION prevent_wallet_modification();

-- 3. purity_score range constraint (0.0 to 1.0)
ALTER TABLE products 
ADD CONSTRAINT chk_purity_score 
CHECK (purity_score IS NULL OR (purity_score >= 0.0 AND purity_score <= 1.0));

-- 4. Prevent negative inventory
ALTER TABLE products 
ADD CONSTRAINT chk_positive_inventory 
CHECK (available_quantity >= 0);

-- 5. Cascade Delete Fixes (Soft Delete enforcement for financial records)
-- (We assume ON DELETE CASCADE was potentially set on orders/wallet_ledgers, we will DROP and recreate them as RESTRICT if they exist, but normally this is done by recreating the constraint explicitly).
-- Since we do not know the exact constraint names, we will execute a dynamic block to fix them if they exist.
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN (
        SELECT tc.table_name, tc.constraint_name
        FROM information_schema.table_constraints AS tc
        JOIN information_schema.key_column_usage AS kcu ON tc.constraint_name = kcu.constraint_name
        JOIN information_schema.constraint_column_usage AS ccu ON ccu.constraint_name = tc.constraint_name
        JOIN information_schema.referential_constraints rc ON tc.constraint_name = rc.constraint_name
        WHERE (tc.table_name = 'orders' OR tc.table_name = 'wallet_ledgers')
          AND ccu.table_name = 'farmers'
          AND rc.delete_rule = 'CASCADE'
    ) LOOP
        EXECUTE 'ALTER TABLE ' || quote_ident(r.table_name) || ' DROP CONSTRAINT ' || quote_ident(r.constraint_name);
        EXECUTE 'ALTER TABLE ' || quote_ident(r.table_name) || ' ADD CONSTRAINT ' || quote_ident(r.constraint_name) || ' FOREIGN KEY(farmer_id) REFERENCES farmers(id) ON DELETE RESTRICT';
    END LOOP;
END $$;
