import os
from pathlib import Path

mig_dir = Path("supabase/migrations")

renames = {
    "55.0_wishlist.sql": "20260805000001_wishlist.sql",
    "56.0_address_book.sql": "20260805000002_address_book.sql",
    "57.0_coupons.sql": "20260805000003_coupons.sql",
    "59.0_identity_migration.sql": "20260805000004_identity_migration.sql",
    "60.0_address_book_rls.sql": "20260805000005_address_book_rls.sql",
    "61.0_products_unit_rename.sql": "20260805000006_products_unit_rename.sql",
    "62.0_escrow_refund_queue.sql": "20260805000007_escrow_refund_queue.sql",
    "patch8_voice_signatures_crypto_keys.sql": "20260805000008_voice_signatures_crypto_keys.sql",
}

for old_name, new_name in renames.items():
    old_p = mig_dir / old_name
    new_p = mig_dir / new_name
    if old_p.exists():
        content = old_p.read_text(encoding="utf-8")
        # Replace uuid_generate_v4() with gen_random_uuid() for reliability
        content = content.replace("uuid_generate_v4()", "gen_random_uuid()")
        new_p.write_text(content, encoding="utf-8")
        old_p.unlink()
        print(f"Renamed and sanitized: {old_name} -> {new_name}")

patch_js = mig_dir / "patch.js"
if patch_js.exists():
    patch_js.unlink()
    print("Deleted patch.js from supabase/migrations")

print("Migration timestamp formatting complete.")
