import os
from pathlib import Path

mig_dir = Path("supabase/migrations")
app_mig = Path("apps/os-gateway/supabase/migrations")

rpc_file = mig_dir / "20260818100004_consolidated_rpc_functions.sql"
content = rpc_file.read_text(encoding="utf-8")

# Add customer column fallback before process_checkout
if "ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS phone TEXT;" not in content:
    content = content.replace(
        "-- 7. Production Hardened Atomic Checkout Transaction",
        """ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS phone_number TEXT;

-- 7. Production Hardened Atomic Checkout Transaction"""
    )
    rpc_file.write_text(content, encoding="utf-8")

for f in mig_dir.glob("*.sql"):
    (app_mig / f.name).write_text(f.read_text(encoding="utf-8"), encoding="utf-8")

print("RPC customer column fallback added and synchronized!")
