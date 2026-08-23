import os
from pathlib import Path

for d in [Path("supabase/migrations"), Path("apps/os-gateway/supabase/migrations")]:
    old_f = d / "20260807000000_harden_rls_policies.sql"
    new_f = d / "20260807100000_harden_rls_policies.sql"
    if old_f.exists():
        content = old_f.read_text(encoding="utf-8")
        new_f.write_text(content, encoding="utf-8")
        old_f.unlink()
        print(f"Renamed in {d}: {old_f.name} -> {new_f.name}")

print("Duplicate timestamp fix complete.")
