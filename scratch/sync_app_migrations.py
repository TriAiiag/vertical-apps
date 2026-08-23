import os
from pathlib import Path
import shutil

root_mig = Path("supabase/migrations")
app_mig = Path("apps/os-gateway/supabase/migrations")

app_files = list(app_mig.glob("*.sql"))
copied = []

for f in app_files:
    dest = root_mig / f.name
    if not dest.exists():
        shutil.copy2(f, dest)
        copied.append(f.name)

print(f"Copied {len(copied)} files from apps/os-gateway/supabase/migrations to root supabase/migrations:")
for c in copied:
    print(f"  - {c}")
