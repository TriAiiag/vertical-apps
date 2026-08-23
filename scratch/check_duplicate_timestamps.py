import os
from pathlib import Path
from collections import Counter

mig_dir = Path("supabase/migrations")
files = sorted(mig_dir.glob("*.sql"))

timestamps = [f.name.split("_")[0] for f in files]
counts = Counter(timestamps)

duplicates = [ts for ts, count in counts.items() if count > 1]
print("Duplicate timestamps found:", duplicates)
for f in files:
    ts = f.name.split("_")[0]
    if ts in duplicates:
        print(f"  - {f.name}")
