"""
Phase-6 Compliance P0s — behavioral tripwires (audit 2026-09-02).

These tests verify the SEAMS the submitted Phase-6 bundle missed, at the
file level (no DB / no npm required — matches this framework's idiom).

They are designed to FAIL on pristine main / the as-submitted bundle and
PASS only after the CORRECTED bundle is applied. Falsifiability map:

  pristine main       → all FAIL (the defects exist)
  as-submitted zip    → M2S2/M2S3/NOBLE/L7W/L9R/A11Y2/CT/BACKFILL FAIL
  corrected bundle    → all PASS

Coverage rationale (one seam per test — each catches a defect class that
shippped in the Phase-6 bundle):
  M2S1/M2S2  M-2 app-bricking seam: bundle's App.tsx wiped localStorage while
             useArbiterClient/useProduceListing/useAuthenticatedFetch still
             read the token from localStorage → every authenticated native
             call 401s.
  M2S3       M-2 phantom dependency: @capacitor-community/encrypted-storage
             does not exist on npm (registry 404 — empirically verified).
             Corrected bundle uses capacitor-secure-storage-plugin.
  NOBLE      L-7/L-8 build break: '@noble/ciphers/chacha' and
             '@noble/hashes/utils' (no .js) fail to resolve on
             @noble/ciphers@2.4.0 (exports map only defines './chacha.js').
             Also: @noble/hashes is a direct dep (ciphers@2.4.0 has none).
  L7W        L-7 write-path: the bundle never updated payout-setup route —
             new bank data kept arriving in plaintext (L-7 not closed).
  L7R        L-7 read-path: display mask must go through field-crypto
             (maskField), not raw slice of the stored value.
  L9R        L-9 data-destruction: bundle deleted ALL farm-media objects
             >180d regardless of live references (harvest_logs.image_url,
             scan_sessions.image_urls, media_moderation.media_url,
             products.verification_images). Corrected route builds the
             referenced-path set first and skips referenced objects.
  A11Y2      A11Y-2: document.documentElement.lang must track i18next
             language (also integrates the fix into the M-2 App.tsx
             replacement — the bundle left the two fixes conflicting).
  L1H        L-1 honesty at the ACTUAL offender: the gateway privacy page
             (linked from the app footer) — not just a new page on the
             marketing site. "absolute rights"/"revoke instantly" removed.
  PACC       Policy-vs-reality accuracy: marketing privacy page must not
             claim AES-GCM (code is ChaCha20-Poly1305), signed URLs for
             farm-media (routes use getPublicUrl), or "hard-deletes DB
             rows" (the cron nulls media refs).
  CT         L-2 audit-trail integrity: consent_type must be derived from
             the accepted consent_text_version, not hardcoded
             'privacy_policy'.
  BACKFILL   L-7/L-8 migration contract: the backfill script referenced by
             both migrations (encrypt-existing-bank-fields.ts) must exist —
             the bundle referenced it but never shipped it.
"""

import os
import re
import glob
from pathlib import Path

REPO = Path(__file__).resolve().parents[4]  # .../vertical-apps


def _read(path: str) -> str:
    p = REPO / path
    return p.read_text(encoding="utf-8", errors="replace") if p.exists() else ""


def _code(path: str) -> str:
    """File content with comments stripped (// and /* */ for TS, <!-- --> for TSX/MD).
    Phase-5 audit lesson: string-presence checks must ignore comments, or the
    auditor's own correction notes trip their own tripwires."""
    text = _read(path)
    text = re.sub(r"/\*\*?.*?\*/", " ", text, flags=re.DOTALL)
    text = re.sub(r"//[^\n]*", " ", text)
    text = re.sub(r"<!--.*?-->", " ", text, flags=re.DOTALL)
    return text


def test_M2S1_app_uses_secure_storage_not_localstorage():
    """App.tsx must read credentials from the vault (secure-storage), never localStorage."""
    src = _read("apps/JayeoneOS-Native/src/App.tsx")
    assert "secureGet" in src, "App.tsx no longer bootstraps credentials from the secure vault"
    assert "migrateLegacyLocalStorage" in src, "App.tsx lost the legacy plaintext migration"
    assert "localStorage.setItem" not in src, "App.tsx still WRITES plaintext localStorage credentials"


def test_M2S2_no_token_reads_left_in_localstorage_consumers():
    """Every native token consumer must be vault-based — the migration wipes localStorage."""
    offenders = []
    for f in glob.glob(str(REPO / "apps/JayeoneOS-Native/src/**/*.ts*"), recursive=True):
        try:
            text = Path(f).read_text(encoding="utf-8", errors="replace")
        except Exception:
            continue
        # strip comments (Phase-5 lesson) and exempt the migrator itself:
        # secure-storage.ts's migrateLegacyLocalStorage is the ONE sanctioned
        # legacy read (it exists to move values OUT of localStorage).
        code = re.sub(r"/\*\*?.*?\*/", " ", text, flags=re.DOTALL)
        code = re.sub(r"//[^\n]*", " ", code)
        if f.endswith("secure-storage.ts"):
            code = code.split("migrateLegacyLocalStorage")[0]
        if "localStorage.getItem('jayeone_access_token'" in code or 'localStorage.getItem("jayeone_access_token"' in code:
            offenders.append(os.path.relpath(f, REPO))
    assert not offenders, (
        "M-2 seam still open — these files read the token from localStorage, "
        f"which the M-2 migration wipes (they will 401 forever): {offenders}"
    )


def test_M2S3_storage_plugin_actually_exists_on_npm():
    """The storage plugin import must not reference the phantom package (registry 404)."""
    src = _read("apps/JayeoneOS-Native/src/lib/secure-storage.ts")
    assert src, "secure-storage.ts is missing — M-2 cannot be applied"
    code = _code("apps/JayeoneOS-Native/src/lib/secure-storage.ts")
    assert "from '@capacitor-community/encrypted-storage'" not in code and 'from "@capacitor-community/encrypted-storage"' not in code, (
        "imports @capacitor-community/encrypted-storage — this package DOES NOT EXIST "
        "on npm (404, verified 2026-09-02); npm install fails at step 1"
    )
    assert "capacitor-secure-storage-plugin" in code, "must import the real plugin (capacitor-secure-storage-plugin)"


def test_NOBLE_noble_cipher_imports_resolve():
    """field-crypto.ts must use .js-suffixed noble subpaths that resolve on current npm."""
    src = _read("apps/os-gateway/src/lib/security/field-crypto.ts")
    assert src, "field-crypto.ts is missing — L-7/L-8 cannot be applied"
    assert "@noble/ciphers/chacha.js" in src, (
        "import '@noble/ciphers/chacha' (no .js) does not resolve on @noble/ciphers@2.x — build breaks"
    )
    assert "@noble/hashes/utils.js" in src, (
        "import '@noble/hashes/utils' (no .js) does not resolve on @noble/hashes@2.x — build breaks"
    )


def test_L7W_payout_setup_encrypts_on_write():
    """The ONLY bank-field writer must store envelopes, not plaintext (L-7 closure)."""
    src = _read("apps/os-gateway/src/app/api/farmer/payout-setup/route.ts")
    assert src, "payout-setup route is missing"
    assert "BankAccountCrypto.encrypt" in src, (
        "payout-setup writes bank_account_number plaintext — L-7 remains OPEN "
        "(bundle shipped the crypto utility but never wired the writer)"
    )
    assert "IfscCrypto.encrypt" in src, "payout-setup writes bank_ifsc_code plaintext"
    # and the response must not leak raw values/envelopes
    assert re.search(r"bank_ifsc_masked|payoutSafe", src), (
        "POST response returns raw bank fields — leaks plaintext IFSC (original bug) or envelopes"
    )


def test_L7R_payout_setup_masks_via_crypto():
    """GET display mask must decrypt via field-crypto (raw slice would mask ciphertext)."""
    src = _read("apps/os-gateway/src/app/api/farmer/payout-setup/route.ts")
    assert "BankAccountCrypto.mask" in src, (
        "display mask slices the stored value — on encrypted rows it would show "
        "the last 4 chars of base64 ciphertext, and it cannot mask legacy rows uniformly"
    )


def test_L9R_data_retention_deletion_is_reference_aware():
    """Storage deletion must skip objects still referenced by live rows."""
    src = _read("apps/os-gateway/src/app/api/cron/data-retention/route.ts")
    assert src, "data-retention route is missing"
    assert "collectReferencedPaths" in src, (
        "deletes ALL farm-media objects >180d by age alone — harvest_logs.image_url, "
        "scan_sessions.image_urls, media_moderation.media_url, products.verification_images "
        "still reference those binaries (data-destruction bug)"
    )
    assert "storage_skipped_referenced_objects" in src, "reference-skip must be observable in the response"


def test_A11Y2_document_lang_tracks_language():
    """App.tsx must keep <html lang> in sync with the active i18next language (WCAG 3.1.1)."""
    src = _read("apps/JayeoneOS-Native/src/App.tsx")
    assert "document.documentElement.lang" in src, "A11Y-2: dynamic lang setter missing from App.tsx"


def test_L1H_gateway_privacy_page_is_honest():
    """The GATEWAY privacy page (the L-1 offender, footer-linked) must not over-promise."""
    src = _read("apps/os-gateway/src/app/privacy/page.tsx")
    assert src, "gateway privacy page missing"
    code = _code("apps/os-gateway/src/app/privacy/page.tsx")
    for phrase in ("absolute rights", "revoke your data permission instantly", "request immediate deletion"):
        assert phrase not in code, (
            f"gateway privacy page still over-promises: '{phrase}' with no backing endpoint (L-1 open at the offender)"
        )


def test_PACC_marketing_privacy_page_claims_match_reality():
    """Marketing-site privacy policy must not assert facts the codebase contradicts."""
    src = _read("apps/triaiiag-web/src/app/legal/privacy/page.tsx")
    assert src, "marketing privacy page missing (MK-5)"
    assert "AES-GCM" not in src and "AES-256-GCM" not in src, (
        "claims AES-GCM but field-crypto.ts implements ChaCha20-Poly1305"
    )
    assert "never public; URLs are signed" not in src, (
        "claims signed/expiring media URLs but upload-clip/upload/farmer-verification use getPublicUrl"
    )
    assert "Cron hard-deletes DB rows" not in src, (
        "claims row hard-deletion but the cron nulls media refs and leaves rows"
    )
    assert "voice_keys" not in src, "references a voice_keys table that does not exist (it is voice_signatures)"


def test_CT_consent_type_derived_from_version():
    """consent_log rows must record the consent type matching the version the user accepted."""
    src = _read("apps/os-gateway/src/app/api/onboard/route.ts")
    assert src, "onboard route missing"
    assert "consentTypeFor" in src, (
        "consent_type hardcoded 'privacy_policy' even when the client attests to "
        "terms/data_processing versions — audit trail mislabels the consent"
    )


def test_BACKFILL_encrypt_existing_script_exists():
    """Both encryption migrations name a backfill script — it must actually ship."""
    p = REPO / "apps/os-gateway/scripts/migrations/encrypt-existing-bank-fields.ts"
    assert p.exists() or (REPO / "scripts/migrations/encrypt-existing-bank-fields.ts").exists(), (
        "migrations 20260825000005/6 reference pnpm tsx scripts/migrations/encrypt-existing-bank-fields.ts "
        "but the script is absent — verification query can never reach 0, DROP can never be enabled"
    )
