import os
import re
from pathlib import Path

mig_dir = Path("supabase/migrations")

table_to_files = {}

for f in sorted(mig_dir.glob("*.sql")):
    content = f.read_text(encoding="utf-8")
    matches = re.finditer(r'CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:[a-zA-Z_][a-zA-Z0-9_]*\.)?([a-zA-Z_][a-zA-Z0-9_]*)', content, re.IGNORECASE)
    for m in matches:
        tname = m.group(1).lower()
        if tname not in table_to_files:
            table_to_files[tname] = []
        table_to_files[tname].append(f.name)

for t, files in table_to_files.items():
    if len(files) > 1:
        print(f"DUPLICATE TABLE: {t} -> {files}")
