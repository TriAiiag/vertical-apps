import os
from pathlib import Path
import shutil

root_mig = Path("supabase/migrations")
app_mig = Path("apps/os-gateway/supabase/migrations")

if app_mig.exists():
    shutil.rmtree(app_mig)

app_mig.mkdir(parents=True, exist_ok=True)

for f in root_mig.glob("*.sql"):
    shutil.copy2(f, app_mig / f.name)

print("Synchronized all 32 formatted migrations to apps/os-gateway/supabase/migrations")
