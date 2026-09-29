import os
import re
from pathlib import Path

def process_file(filepath):
    content = filepath.read_text(encoding='utf-8')
    lines = content.splitlines()
    changed = False
    
    for i in range(len(lines)):
        line = lines[i]
        catch_match = re.search(r'\}\s*catch\s*\(\s*(\w+)(?::\s*any)?\s*\)\s*\{', line)
        if catch_match:
            var = catch_match.group(1)
            window = "\n".join(lines[i:min(i+10, len(lines))])
            if not re.search(rf'console\.(error|warn)\s*\([^)]*{re.escape(var)}', window) and not re.search(rf'\bthrow\s+{re.escape(var)}\b', window):
                # Insert console.error
                indent = len(line) - len(line.lstrip())
                insert_str = " " * (indent + 4) + f'console.error("[route] Error:", {var});'
                lines.insert(i+1, insert_str)
                changed = True
                
    if changed:
        filepath.write_text("\n".join(lines) + "\n", encoding='utf-8')
        print(f"Fixed: {filepath}")

api_dir = Path(r'C:\Users\srami\TriAiiag_Jayeon_oS\sample\apps\os-gateway\src\app\api')
for file in api_dir.rglob('route.ts'):
    process_file(file)
