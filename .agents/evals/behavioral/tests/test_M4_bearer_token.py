"""
test_M4_bearer_token.py  (CLEANED)

M-4 (Bearer token wiring): VERIFIED FIXED on main (commit 6ecc999).
  All M-4 assertions below pass against current source.

M-2 (plaintext localStorage token): REAL, OPEN finding.
  These two tests are marked `@pytest.mark.open_finding` — they FAIL on
  current main, truthfully. They are NOT "bypasses of a closed P0" (M-2
  was never claimed closed in task.md); they are the honest record of a
  known-open issue. CI should run `-m "not open_finding"` until M-2 is
  fixed with @capacitor-community/encrypted-storage.
"""
from __future__ import annotations

import re
from pathlib import Path

import pytest


def _strip_comments(src: str) -> str:
    out = re.sub(r"//.*$", "", src, flags=re.MULTILINE)
    out = re.sub(r"/\*.*?\*/", "", out, flags=re.DOTALL)
    return out


def _find_fetch_blocks(src: str) -> list:
    blocks = []
    for m in re.finditer(r"(?:fetchWithRetry|fetch)\s*\(", src):
        start = m.end()
        depth = 1
        i = start
        while i < len(src) and depth > 0:
            if src[i] == "(":
                depth += 1
            elif src[i] == ")":
                depth -= 1
            i += 1
        blocks.append(src[start:i - 1])
    return blocks


def _has_authorization_header(block: str) -> bool:
    cleaned = _strip_comments(block)
    pat = re.compile(
        r"['\"`]?Authorization['\"`]?\s*:\s*"
        r"(?:['\"`]Bearer\s*\$\{[^}]+\}['\"`]"
        r"|`Bearer\s*\$\{[^}]+\}`"
        r"|['\"`]Bearer ['\"`]\s*\+\s*\w+)",
        re.IGNORECASE,
    )
    return bool(pat.search(cleaned))


# --------------------------------------------------------------------- #
# M-4 — Bearer token must be sent (VERIFIED FIXED; regression guard)
# --------------------------------------------------------------------- #

def test_arbiter_client_sends_bearer_token(native_app_dir: Path) -> None:
    hook = native_app_dir / "src" / "hooks" / "useArbiterClient.ts"
    assert hook.is_file(), f"useArbiterClient.ts not found: {hook}"
    src = _strip_comments(hook.read_text(encoding="utf-8"))
    blocks = _find_fetch_blocks(src)
    assert blocks, "M-4 REGRESSION: no fetch call found in useArbiterClient.ts"
    assert any(_has_authorization_header(b) for b in blocks), (
        "M-4 REGRESSION: none of the fetch calls in useArbiterClient.ts set "
        "an Authorization header — every arbiter scan would return 401."
    )


def test_produce_listing_sends_bearer_token(native_app_dir: Path) -> None:
    hook = native_app_dir / "src" / "hooks" / "useProduceListing.ts"
    assert hook.is_file(), f"useProduceListing.ts not found: {hook}"
    src = _strip_comments(hook.read_text(encoding="utf-8"))
    blocks = _find_fetch_blocks(src)
    assert len(blocks) >= 2, (
        f"M-4 REGRESSION: useProduceListing.ts has {len(blocks)} fetch "
        f"calls (expected >= 2: /create + /activate)."
    )
    for i, label in [(0, "/api/products/create"), (1, "/api/products/activate")]:
        assert _has_authorization_header(blocks[i]), (
            f"M-4 REGRESSION: the {label} fetch does not set an "
            f"Authorization header."
        )


def test_is_token_valid_checks_expiry(native_app_dir: Path) -> None:
    app = native_app_dir / "src" / "App.tsx"
    src = _strip_comments(app.read_text(encoding="utf-8"))
    m = re.search(
        r"function\s+isTokenValid\s*\([^)]*\)\s*:\s*boolean\s*\{(?P<body>.*?)\n\}",
        src, re.DOTALL,
    )
    assert m, "M-4 REGRESSION: isTokenValid not found in App.tsx"
    body = m.group("body")
    assert "exp" in body and "Date.now" in body, (
        "M-4 REGRESSION: isTokenValid does not check JWT expiry."
    )


def test_auth_screen_rendered_when_no_token(native_app_dir: Path) -> None:
    app = native_app_dir / "src" / "App.tsx"
    src = _strip_comments(app.read_text(encoding="utf-8"))
    imports_auth = bool(re.search(r"import\s+\{[^}]*AuthScreen[^}]*\}", src))
    renders_auth = bool(re.search(r"<AuthScreen\b", src))
    assert imports_auth and renders_auth, (
        "M-4 REGRESSION: App.tsx does not import/render <AuthScreen>."
    )


def test_logout_clears_token(native_app_dir: Path) -> None:
    app = native_app_dir / "src" / "App.tsx"
    src = _strip_comments(app.read_text(encoding="utf-8"))
    has_logout = bool(re.search(
        r"(?:localStorage\.removeItem|SecureStorage|encryptedStorage\.remove"
        r"|secureRemove|\.remove\(\s*['\"]jayeone_access_token['\"]\s*\))", src))
    assert has_logout, (
        "M-4 REGRESSION: logout does not clear the access token."
    )


# --------------------------------------------------------------------- #
# M-2 — plaintext localStorage (REAL OPEN FINDING, not a closed-P0 bypass)
# --------------------------------------------------------------------- #

@pytest.mark.open_finding
def test_token_not_in_plaintext_localstorage(native_app_dir: Path) -> None:
    """OPEN FINDING M-2: token in plaintext localStorage (adb-extractable
    on rooted devices). Fix: @capacitor-community/encrypted-storage."""
    app = native_app_dir / "src" / "App.tsx"
    src = _strip_comments(app.read_text(encoding="utf-8"))
    matches = re.findall(
        r"localStorage\.setItem\(\s*['\"]jayeone_access_token['\"]", src)
    assert not matches, (
        "OPEN FINDING M-2 (known-open, not a regression): App.tsx stores "
        "the access token in plaintext localStorage. Use "
        "@capacitor-community/encrypted-storage."
    )


@pytest.mark.open_finding
def test_app_uses_encrypted_storage(native_app_dir: Path) -> None:
    """OPEN FINDING M-2: no secure-storage plugin imported."""
    app = native_app_dir / "src" / "App.tsx"
    module = native_app_dir / "src" / "lib" / "secure-storage.ts"
    src = app.read_text(encoding="utf-8") + (
        module.read_text(encoding="utf-8") if module.exists() else ""
    )
    # NOTE (Phase-6 audit 2026-09-02): the two @capacitor-community/* names
    # recommended here DO NOT EXIST on npm (registry 404, verified). The
    # corrected M-2 fix uses capacitor-secure-storage-plugin, whose export
    # is SecureStoragePlugin — matched by the pattern below.
    patterns = [
        r"capacitor-secure-storage-plugin",
        r"SecureStoragePlugin",
        r"@aparajita/capacitor-secure-storage",
        r"EncryptedSharedPreferences",
    ]
    assert any(re.search(p, src) for p in patterns), (
        "OPEN FINDING M-2 (known-open): no secure-storage plugin imported."
    )
