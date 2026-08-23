import os
import re
import json
from pathlib import Path

sql_dir = Path("apps/os-gateway/scripts/sql")
files = sorted([f for f in sql_dir.iterdir() if f.suffix == ".sql"])

inventory = []

for idx, f in enumerate(files, 1):
    content = f.read_text(encoding="utf-8", errors="ignore")
    
    # Extract tables created/altered
    created_tables = re.findall(r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?([a-zA-Z0-9_]+)", content, re.IGNORECASE)
    altered_tables = re.findall(r"ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:public\.)?([a-zA-Z0-9_]+)", content, re.IGNORECASE)
    
    # Extract functions created
    functions = re.findall(r"CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?([a-zA-Z0-9_]+)\s*\(([^)]*)\)", content, re.IGNORECASE)
    func_names = [f"{name}({args.strip()})" for name, args in functions]
    
    # Extract triggers
    triggers = re.findall(r"CREATE\s+TRIGGER\s+([a-zA-Z0-9_]+)\s+(?:BEFORE|AFTER)\s+([a-zA-Z0-9_\s]+)\s+ON\s+(?:public\.)?([a-zA-Z0-9_]+)", content, re.IGNORECASE)
    trigger_names = [f"{t[0]} ON {t[2]}" for t in triggers]
    
    # Extract indexes
    indexes = re.findall(r"CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z0-9_]+)\s+ON\s+(?:public\.)?([a-zA-Z0-9_]+)", content, re.IGNORECASE)
    index_names = [f"{i[0]} ON {i[1]}" for i in indexes]
    
    # Extract RLS policies
    policies = re.findall(r"CREATE\s+POLICY\s+\"?([^\"]+)\"?\s+ON\s+(?:public\.)?([a-zA-Z0-9_]+)", content, re.IGNORECASE)
    policy_names = [f"{p[0]} ON {p[1]}" for p in policies]
    
    all_touched = []
    if created_tables:
        all_touched.append(f"Tables: {', '.join(set(created_tables))}")
    if altered_tables:
        all_touched.append(f"Altered: {', '.join(set(altered_tables))}")
    if func_names:
        all_touched.append(f"Functions: {', '.join(func_names)}")
    if trigger_names:
        all_touched.append(f"Triggers: {', '.join(trigger_names)}")
    if index_names:
        all_touched.append(f"Indexes: {', '.join(index_names)}")
    if policy_names:
        all_touched.append(f"Policies: {', '.join(policy_names[:3])}{'...' if len(policy_names)>3 else ''}")
        
    touched_summary = "; ".join(all_touched) if all_touched else "General DDL/DML"
    
    # Domain classification
    fname = f.name.lower()
    if any(k in fname for k in ["index", "hybrid_search", "search_vector"]):
        domain = "Indexes & Search"
        target_migration = "20260818100001_consolidated_indexes.sql"
    elif any(k in fname for k in ["wallet", "payout", "expense", "payment", "cod", "tax"]):
        domain = "Financial & Ledgers"
        target_migration = "20260818100002_consolidated_financial_ledgers.sql"
    elif any(k in fname for k in ["rls", "security", "rbac", "role"]):
        domain = "RLS & Security"
        target_migration = "20260818100003_consolidated_rls_policies.sql"
    elif any(k in fname for k in ["rpc", "checkout", "cancel", "function", "trust_score", "calculate"]):
        domain = "Functions & RPC"
        target_migration = "20260818100004_consolidated_rpc_functions.sql"
    elif any(k in fname for k in ["trigger", "updated_at", "audit"]):
        domain = "Triggers & Audits"
        target_migration = "20260818100005_consolidated_triggers.sql"
    elif any(k in fname for k in ["vault", "embedding", "semantic"]):
        domain = "Vault & Search"
        target_migration = "20260818100006_consolidated_search_and_vault.sql"
    else:
        domain = "Core Entities & Columns"
        target_migration = "20260818100000_consolidated_core_entities.sql"
        
    inventory.append({
        "num": idx,
        "name": f.name,
        "size": f.stat().st_size,
        "domain": domain,
        "touched": touched_summary,
        "functions": func_names,
        "created_tables": created_tables,
        "target_migration": target_migration
    })

print(f"Total files scanned: {len(inventory)}")
with open("inventory_extracted.json", "w", encoding="utf-8") as out:
    json.dump(inventory, out, indent=2)
print("Saved to inventory_extracted.json")
