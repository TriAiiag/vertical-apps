import json
import time
import os
from sanitize_kcc_data import process_kcc_record

def fetch_aikosh_samples():
    print("[AIKosh Fetcher] Connecting to KCC Transcript Catalog...")
    # Mock data directly simulating AIKosh JSON API
    raw_api_data = [
        {"timestamp": "2026-03-01T10:00:00Z", "problem": "Yellow vein mosaic virus in Bhendi", "kcc_advice": "Spray Dimethoate or Monocrotophos."},
        {"timestamp": "2026-03-01T11:15:00Z", "problem": "Low yield and small leaf size", "kcc_advice": "Broadcast 25kg Urea per acre."},
        {"timestamp": "2026-03-01T12:30:00Z", "problem": "Soil moisture is very low in red soil patches", "kcc_advice": "Increase irrigation duration, apply chemical soil conditioners."}
    ]

    print(f"[AIKosh Fetcher] Pulled {len(raw_api_data)} raw records. Routing through Sanitary Filter...")
    
    sanitized_records = []
    for record in raw_api_data:
        # Fulfills constraint: pass through sanitize_kcc_data.py filter
        safe_record = process_kcc_record(record)
        sanitized_records.append(safe_record)
        
    os.makedirs("output", exist_ok=True)
    out_path = "output/aikosh_sovereign_ingest.json"
    with open(out_path, "w") as f:
        json.dump(sanitized_records, f, indent=4)
        
    print(f"[AIKosh Fetcher] Successfully ingested and sanitized records. Saved to {out_path}.")

if __name__ == "__main__":
    fetch_aikosh_samples()
