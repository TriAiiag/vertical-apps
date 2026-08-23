import os
from pathlib import Path

mig_dir = Path("supabase/migrations")
app_mig = Path("apps/os-gateway/supabase/migrations")

vault_file = mig_dir / "20260818100006_consolidated_search_and_vault.sql"
content = vault_file.read_text(encoding="utf-8")

if "ALTER TABLE public.knowledge_vault ADD COLUMN IF NOT EXISTS embedding" not in content:
    content = content.replace(
        "-- 6. Knowledge Vault Match RPC",
        """ALTER TABLE public.knowledge_vault
    ADD COLUMN IF NOT EXISTS embedding vector(768),
    ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

-- 6. Knowledge Vault Match RPC"""
    )
    vault_file.write_text(content, encoding="utf-8")

for f in mig_dir.glob("*.sql"):
    (app_mig / f.name).write_text(f.read_text(encoding="utf-8"), encoding="utf-8")

print("Added knowledge_vault embedding column alter and synchronized!")
