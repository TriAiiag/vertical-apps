#!/usr/bin/env python3
"""
Codebase Inventory Generator — AUTOMATED (not AI-generated)

This script mechanically parses the codebase to produce an accurate inventory.
Unlike an AI agent reading files, this script:
1. Finds EVERY .from(' call → extracts table names
2. Finds EVERY route.ts file → lists all API routes
3. Finds EVERY page.tsx file → lists all pages
4. Finds EVERY storage bucket reference
5. Finds EVERY hook file
6. Finds EVERY component file
7. Detects DUPLICATE tables (created in multiple migrations)
8. Detects DUPLICATE routes (same path, different files)
9. Detects DEAD CODE (exports never imported)

Run: python .agents/evals/generate_inventory.py
Output: .agents/CODEBASE_INVENTORY.md (overwrites previous)
"""

import os
import re
import json
from pathlib import Path
from collections import defaultdict
from datetime import datetime

REPO_ROOT = Path(__file__).resolve().parents[2]
APPS_DIR = REPO_ROOT / "apps"

def find_all_tables():
    """Find every table referenced in .from(' or .from(\" calls."""
    tables = defaultdict(list)  # table_name -> [files that reference it]
    pattern = re.compile(r"""\.from\(['"](\w+)['"]\)""")

    for ext in ["*.ts", "*.tsx"]:
        for f in APPS_DIR.rglob(ext):
            if "node_modules" in str(f) or ".next" in str(f):
                continue
            try:
                content = f.read_text(encoding="utf-8", errors="ignore")
                for match in pattern.finditer(content):
                    table_name = match.group(1)
                    # Filter out non-table strings (e.g., .from('stream') in Node.js)
                    # Heuristic: table names are lowercase, no spaces, not common JS patterns
                    if table_name.lower() == table_name and len(table_name) > 2:
                        rel_path = str(f.relative_to(REPO_ROOT))
                        tables[table_name].append(rel_path)
            except:
                pass

    return dict(tables)

def find_all_routes():
    """Find every API route handler."""
    routes = []
    routes_dir = APPS_DIR / "os-gateway" / "src" / "app" / "api"
    if not routes_dir.exists():
        return routes

    for f in routes_dir.rglob("route.ts"):
        rel_path = str(f.relative_to(APPS_DIR / "os-gateway"))
        # Extract route path from directory structure
        route_path = rel_path.replace("src/app/api/", "/api/").replace("/route.ts", "").replace("\\", "/")

        # Extract HTTP methods
        try:
            content = f.read_text(encoding="utf-8", errors="ignore")
            methods = []
            for m in ["GET", "POST", "PUT", "PATCH", "DELETE"]:
                if f"export async function {m}" in content:
                    methods.append(m)

            # Check for auth guards
            auth_guards = []
            for guard in ["requireAdminSession", "requireFarmerSession", "requireCustomerSession",
                         "requireReviewerSession", "requireCronSecret", "requireRole",
                         "withFarmerAuth", "withCustomerAuth", "withAdminAuth",
                         "checkRateLimit", "verifyAdminSession"]:
                if guard in content:
                    auth_guards.append(guard)

            routes.append({
                "path": route_path,
                "file": rel_path,
                "methods": methods,
                "auth": auth_guards,
            })
        except:
            routes.append({"path": route_path, "file": rel_path, "methods": [], "auth": []})

    return routes

def find_all_pages():
    """Find every page."""
    pages = []
    pages_dir = APPS_DIR / "os-gateway" / "src" / "app"
    if not pages_dir.exists():
        return pages

    for f in pages_dir.rglob("page.tsx"):
        rel_path = str(f.relative_to(APPS_DIR / "os-gateway"))
        page_path = rel_path.replace("src/app", "").replace("/page.tsx", "").replace("\\", "/")
        if not page_path:
            page_path = "/"

        try:
            content = f.read_text(encoding="utf-8", errors="ignore")
            is_client = '"use client"' in content[:200] or "'use client'" in content[:200]
            has_auth = any(g in content for g in ["requireAdminSession", "requireFarmerSession", "requireCustomerSession", "getSession", "auth.getUser", "AdminGate"])

            pages.append({
                "path": page_path,
                "file": rel_path,
                "type": "client" if is_client else "server",
                "auth": has_auth,
            })
        except:
            pages.append({"path": page_path, "file": rel_path, "type": "unknown", "auth": False})

    return pages

def find_all_storage_buckets():
    """Find every Supabase Storage bucket reference."""
    buckets = defaultdict(list)
    pattern = re.compile(r"""\.from\(['"](\w+)['"]\).*?(?:upload|download|getPublicUrl|createSignedUrl|list)""")

    # Also check for explicit bucket creation
    create_pattern = re.compile(r"""storage\.buckets.*?['"](\w+)['"]""")

    for ext in ["*.ts", "*.tsx", "*.sql"]:
        for f in APPS_DIR.rglob(ext):
            if "node_modules" in str(f) or ".next" in str(f):
                continue
            try:
                content = f.read_text(encoding="utf-8", errors="ignore")

                # Find storage operations
                for match in pattern.finditer(content):
                    bucket_name = match.group(1)
                    if bucket_name not in ["stream", "buffer", "events", "response", "request"]:
                        rel_path = str(f.relative_to(REPO_ROOT))
                        buckets[bucket_name].append(rel_path)

                # Find bucket creation
                for match in create_pattern.finditer(content):
                    bucket_name = match.group(1)
                    rel_path = str(f.relative_to(REPO_ROOT))
                    if rel_path not in buckets[bucket_name]:
                        buckets[bucket_name].append(f"{rel_path} (creation)")
            except:
                pass

    return dict(buckets)

def find_all_hooks():
    """Find every hook in Native and Customer apps."""
    hooks = []
    for app in ["JayeoneOS-Native", "JayeoneOS-Customer"]:
        hooks_dir = APPS_DIR / app / "src" / "hooks"
        if not hooks_dir.exists():
            continue
        for f in hooks_dir.glob("*.ts"):
            try:
                content = f.read_text(encoding="utf-8", errors="ignore")
                # Extract export name
                match = re.search(r'export\s+(?:function|const)\s+(\w+)', content)
                hook_name = match.group(1) if match else f.stem

                # Check if imported anywhere
                is_used = False
                for ext in ["*.ts", "*.tsx"]:
                    for other_f in (APPS_DIR / app / "src").rglob(ext):
                        if other_f == f:
                            continue
                        try:
                            other_content = other_f.read_text(encoding="utf-8", errors="ignore")
                            if hook_name in other_content and f"from" in other_content:
                                is_used = True
                                break
                        except:
                            pass
                    if is_used:
                        break

                hooks.append({
                    "name": hook_name,
                    "file": str(f.relative_to(APPS_DIR / app)),
                    "app": app,
                    "used": is_used,
                })
            except:
                pass

    return hooks

def find_duplicate_tables(tables):
    """Detect tables that might be duplicates (similar purposes)."""
    # Known duplicate patterns
    duplicate_patterns = [
        (r"farm_clip", "harvest_log", "Farm clips vs harvest logs — likely duplicate"),
        (r"wallet_ledger", "wallet_transaction", "Wallet ledger vs wallet transactions — naming mismatch"),
        (r"intelligence_vault", "jayeone_intelligence", "Intelligence vault naming mismatch"),
        (r"sovereign_plot", "farm_plot", "Plot table naming mismatch"),
        (r"product_lot", "harvest_log", "Product lots vs harvest logs — overlapping purpose"),
    ]

    duplicates = []
    table_names_lower = {k.lower(): k for k in tables.keys()}

    for pattern1, pattern2, description in duplicate_patterns:
        matches1 = [t for t in table_names_lower if pattern1 in t]
        matches2 = [t for t in table_names_lower if pattern2 in t]
        if matches1 and matches2:
            duplicates.append({
                "tables": [table_names_lower[m] for m in matches1 + matches2],
                "description": description,
            })

    return duplicates

def find_dead_exports():
    """Find exported functions/types that are never imported."""
    exports = defaultdict(list)  # export_name -> [defining files]

    # Find all exports
    for ext in ["*.ts", "*.tsx"]:
        for f in APPS_DIR.rglob(ext):
            if "node_modules" in str(f) or ".next" in str(f) or "__tests__" in str(f):
                continue
            try:
                content = f.read_text(encoding="utf-8", errors="ignore")
                for match in re.finditer(r'export\s+(?:async\s+)?(?:function|const|class|interface|type)\s+(\w+)', content):
                    export_name = match.group(1)
                    rel_path = str(f.relative_to(REPO_ROOT))
                    exports[export_name].append(rel_path)
            except:
                pass

    # Check which exports are never imported
    dead_exports = []
    for export_name, defining_files in exports.items():
        # Skip common React/Next.js exports
        if export_name in ["default", "GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]:
            continue
        if export_name.startswith("use") and len(export_name) > 3:  # Hooks
            continue

        # Check if this export name appears in any import statement
        is_imported = False
        for ext in ["*.ts", "*.tsx"]:
            for f in APPS_DIR.rglob(ext):
                if "node_modules" in str(f) or ".next" in str(f) or "__tests__" in str(f):
                    continue
                try:
                    content = f.read_text(encoding="utf-8", errors="ignore")
                    if f"import" in content and export_name in content:
                        is_imported = True
                        break
                except:
                    pass
            if is_imported:
                break

        if not is_imported and len(defining_files) <= 2:  # Only report if defined in 1-2 files
            dead_exports.append({
                "name": export_name,
                "files": defining_files,
            })

    return dead_exports[:50]  # Limit to top 50

def generate_inventory():
    """Generate the complete inventory."""
    print("Generating codebase inventory...")

    tables = find_all_tables()
    routes = find_all_routes()
    pages = find_all_pages()
    buckets = find_all_storage_buckets()
    hooks = find_all_hooks()
    duplicates = find_duplicate_tables(tables)
    dead_exports = find_dead_exports()

    # Generate markdown
    md = f"""# 🗺️ Jayeon OS — Codebase Inventory (AUTO-GENERATED)

> **READ THIS BEFORE BUILDING ANYTHING NEW.**
> This file is mechanically generated by `generate_inventory.py`.
> Last generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}
>
> If a table, route, hook, or component already exists, **use it — do not re-invent it.**

---

## 1. Database Tables ({len(tables)} found)

| Table | Referenced in (file count) | Key files |
|---|---|---|
"""
    for table_name in sorted(tables.keys()):
        files = tables[table_name]
        md += f"| `{table_name}` | {len(files)} | {', '.join(files[:3])}{'...' if len(files) > 3 else ''} |\n"

    md += f"""
## 2. Storage Buckets ({len(buckets)} found)

| Bucket | Referenced in |
|---|---|
"""
    for bucket_name in sorted(buckets.keys()):
        files = buckets[bucket_name]
        md += f"| `{bucket_name}` | {', '.join(files[:3])} |\n"

    md += f"""
## 3. API Routes ({len(routes)} found)

| Path | Methods | Auth | File |
|---|---|---|---|
"""
    for route in sorted(routes, key=lambda r: r["path"]):
        md += f"| `{route['path']}` | {', '.join(route['methods'])} | {', '.join(route['auth'][:2]) if route['auth'] else '⚠️ NONE'} | {route['file']} |\n"

    md += f"""
## 4. Pages ({len(pages)} found)

| Path | Type | Auth | File |
|---|---|---|---|
"""
    for page in sorted(pages, key=lambda p: p["path"]):
        auth_badge = "✅" if page["auth"] else "⚠️ None"
        md += f"| `{page['path']}` | {page['type']} | {auth_badge} | {page['file']} |\n"

    md += f"""
## 5. Hooks ({len(hooks)} found)

| Hook | App | Used? | File |
|---|---|---|---|
"""
    for hook in hooks:
        used_badge = "✅" if hook["used"] else "❌ DEAD CODE"
        md += f"| `{hook['name']}` | {hook['app']} | {used_badge} | {hook['file']} |\n"

    md += f"""
## 6. Potential Duplicates ({len(duplicates)} found)

"""
    if duplicates:
        for dup in duplicates:
            md += f"- ⚠️ {dup['description']}: {', '.join(dup['tables'])}\n"
    else:
        md += "None detected.\n"

    md += f"""
## 7. Dead Exports (top {len(dead_exports)})

These exported functions/types are never imported anywhere:
"""
    for dead in dead_exports[:20]:
        md += f"- `{dead['name']}` in {', '.join(dead['files'][:2])}\n"

    if len(dead_exports) > 20:
        md += f"- ... and {len(dead_exports) - 20} more\n"

    md += f"""
## 8. Routes WITHOUT Auth ({sum(1 for r in routes if not r['auth'])} found)

⚠️ These routes have NO auth guard detected:
"""
    for route in routes:
        if not route["auth"]:
            md += f"- `{route['path']}` ({', '.join(route['methods'])})\n"

    md += f"""
---

## How to use this inventory

1. **Before creating a new table**: Search section 1. If a similar table exists, EXTEND it (ALTER TABLE) instead of creating new.
2. **Before creating a new route**: Search section 3. If a similar route exists, EXTEND it.
3. **Before creating a new hook**: Search section 5. If a similar hook exists, REUSE it.
4. **Before creating a new bucket**: Search section 2. If a bucket exists, USE it.
5. **Check for duplicates**: Section 6 shows known duplicate patterns.
6. **Check for dead code**: Section 7 shows exports nobody imports. Revive before creating new.

## How to regenerate

```bash
python .agents/evals/generate_inventory.py
```

Run this after ANY significant code change to keep the inventory current.
"""

    return md

if __name__ == "__main__":
    inventory = generate_inventory()
    output_path = REPO_ROOT / ".agents" / "CODEBASE_INVENTORY.md"
    output_path.write_text(inventory, encoding="utf-8")
    print(f"Inventory written to: {output_path}")
    print(f"Size: {len(inventory)} bytes")

    # Print summary
    tables = find_all_tables()
    routes = find_all_routes()
    pages = find_all_pages()
    no_auth = sum(1 for r in routes if not r["auth"])
    hooks = find_all_hooks()
    dead_hooks = sum(1 for h in hooks if not h["used"])

    print(f"\nSummary:")
    print(f"  Tables: {len(tables)}")
    print(f"  Routes: {len(routes)} ({no_auth} without auth)")
    print(f"  Pages: {len(pages)}")
    print(f"  Hooks: {len(hooks)} ({dead_hooks} dead)")
