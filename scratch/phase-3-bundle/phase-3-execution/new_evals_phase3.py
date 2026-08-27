# ──────────────────────────────────────────────────
# CATEGORY 6: PHASE 3 SECURITY REGRESSION PREVENTION
# Evals that catch the Phase 3 P0s (S-1, S-5, A-1, A-2, M-1, M-4).
# Each eval is a failing-first test: fails today, passes after fix.
# ──────────────────────────────────────────────────
#
# These evals complement the Phase 1 evals (S-1, C-2, I18N-1, O-7, L-6).
# Together, the 11 evals cover the highest-priority P0s across all phases.
#


def eval_onboard_requires_authentication() -> EvalResult:
    """
    PROBE: Does /api/onboard require an authenticated session?
    PASS:  Route returns 401 when no session is present.
    FAIL:  Route allows anonymous onboarding (catches S-5).
    WHY:   Without auth, anyone can self-register as a farmer with arbitrary
           phone numbers — enabling identity hijacking and mass fake creation.
    RED:   Will FAIL until S-5 fix adds requireFarmerSession() to onboard route.
    """
    onboard_file = APPS_DIR / "os-gateway" / "src" / "app" / "api" / "onboard" / "route.ts"
    if not onboard_file.exists():
        return EvalResult(
            name="Onboard Requires Authentication",
            category="Security",
            score=0,
            explanation="Onboard route file not found.",
            evidence=f"Missing: {onboard_file}",
        )

    content = onboard_file.read_text(encoding="utf-8", errors="ignore")

    # Check for authentication requirement
    has_auth_check = bool(re.search(
        r"requireFarmerSession|requireUserSession|require.*Session|getUser\(\).*\n.*if\s*\(\s*!user",
        content
    ))

    # Check for the INSECURE pattern: userId = user?.id || null (allows null)
    has_insecure_fallthrough = bool(re.search(
        r"user(?:Id)?\s*=\s*user\?\.id\s*\|\|\s*null",
        content
    ))

    # Check for 401 response (auth required)
    has_401_response = "401" in content

    if has_auth_check and has_401_response and not has_insecure_fallthrough:
        return EvalResult(
            name="Onboard Requires Authentication",
            category="Security",
            score=1,
            explanation="Onboard route requires authenticated session.",
            evidence="Auth check + 401 response present, no null fallthrough",
        )

    return EvalResult(
        name="Onboard Requires Authentication",
        category="Security",
        score=0,
        explanation="Onboard route allows anonymous access — anyone can self-register as a farmer.",
        evidence=f"auth_check={has_auth_check}, insecure_fallthrough={has_insecure_fallthrough}, has_401={has_401_response}",
    )


def eval_multi_sig_voice_auth_not_mocked() -> EvalResult:
    """
    PROBE: Is MultiSigVoiceAuth.verifyDualSignatures() still a mock that returns true?
    PASS:  Function does NOT contain hardcoded success mock patterns.
    FAIL:  Mock patterns detected (catches A-1).
    WHY:   A mock that always returns true means anyone can broadcast "verified cure"
           text to all farmers — combined with S-1 admin backdoor, full compromise.
    RED:   Will FAIL until A-1 fix removes the hardcoded mock.
    """
    multi_sig_file = APPS_DIR / "os-gateway" / "src" / "lib" / "ai" / "sov-stack" / "multi-sig-auth.ts"
    if not multi_sig_file.exists():
        return EvalResult(
            name="Multi-Sig Voice Auth Not Mocked",
            category="Security",
            score=0,
            explanation="Multi-sig auth file not found.",
            evidence=f"Missing: {multi_sig_file}",
        )

    content = multi_sig_file.read_text(encoding="utf-8", errors="ignore")

    # Detect mock patterns
    mock_patterns = [
        # Hardcoded voice signatures
        r'speakerId:\s*["\']founder_id["\']',
        r'speakerId:\s*["\']regional_manager_id["\']',
        # Hardcoded confidence values in return
        r'confidence:\s*0\.9[89]',
        # setTimeout simulating async work
        r'setTimeout\s*\(\s*\(\)\s*=>',
        # "Mocking" comments
        r'//\s*Moc?king',
        r'//\s*Simulat',
    ]

    violations = []
    for pattern in mock_patterns:
        matches = re.findall(pattern, content, re.IGNORECASE)
        if matches:
            violations.append(f"pattern '{pattern}' matched {len(matches)}x")

    # Check for fail-closed pattern (env var check)
    has_fail_closed = bool(re.search(
        r"BIOMETRIC_SERVICE_URL|process\.env\..*BIOMETRIC",
        content
    ))

    if not violations and has_fail_closed:
        return EvalResult(
            name="Multi-Sig Voice Auth Not Mocked",
            category="Security",
            score=1,
            explanation="No mock patterns detected, fail-closed env var check present.",
            evidence=f"mock_patterns=0, fail_closed={has_fail_closed}",
        )

    return EvalResult(
        name="Multi-Sig Voice Auth Not Mocked",
        category="Security",
        score=0,
        explanation="Multi-sig voice auth is a mock that always returns true.",
        evidence=f"violations={violations[:3]}, fail_closed={has_fail_closed}",
    )


def eval_anthropic_proxy_has_allowlist() -> EvalResult:
    """
    PROBE: Does the Anthropic proxy validate model + max_tokens?
    PASS:  Proxy has ALLOWED_MODELS allowlist + MAX_TOKENS cap.
    FAIL:  Proxy forwards entire client body without validation (catches A-2).
    WHY:   Without validation, a malicious client can use expensive models
           (Opus) or send huge max_tokens — cost DoS + PII exfiltration.
    RED:   Will FAIL until A-2 fix adds allowlist + caps.
    """
    proxy_file = APPS_DIR / "os-gateway" / "src" / "app" / "api" / "ai" / "anthropic-proxy" / "route.ts"
    if not proxy_file.exists():
        return EvalResult(
            name="Anthropic Proxy Has Allowlist",
            category="Security",
            score=0,
            explanation="Anthropic proxy file not found.",
            evidence=f"Missing: {proxy_file}",
        )

    content = proxy_file.read_text(encoding="utf-8", errors="ignore")

    # Check for model allowlist
    has_model_allowlist = bool(re.search(
        r"ALLOWED_MODELS|allowedModels|MODEL_ALLOWLIST",
        content
    ))

    # Check for max_tokens cap
    has_max_tokens_cap = bool(re.search(
        r"MAX_TOKENS|maxTokens.*4096|max_tokens.*4096",
        content
    ))

    # Check for body passthrough (INSECURE — the broken pattern)
    has_passthrough = bool(re.search(
        r"body:\s*JSON\.stringify\(body\)",
        content
    ))

    if has_model_allowlist and has_max_tokens_cap and not has_passthrough:
        return EvalResult(
            name="Anthropic Proxy Has Allowlist",
            category="Security",
            score=1,
            explanation="Proxy validates model + max_tokens, no body passthrough.",
            evidence=f"allowlist={has_model_allowlist}, cap={has_max_tokens_cap}, passthrough={has_passthrough}",
        )

    return EvalResult(
        name="Anthropic Proxy Has Allowlist",
        category="Security",
        score=0,
        explanation="Anthropic proxy forwards entire client body without validation.",
        evidence=f"allowlist={has_model_allowlist}, cap={has_max_tokens_cap}, passthrough={has_passthrough}",
    )


def eval_android_apk_minified() -> EvalResult:
    """
    PROBE: Is the release APK minified?
    PASS:  build.gradle has minifyEnabled true in release buildType.
    FAIL:  minifyEnabled false (catches M-1).
    WHY:   Without minification, the full source is extractable via APK
           decompilation — hardcoded keys, business logic, all visible.
    RED:   Will FAIL until M-1 fix enables minification.
    """
    gradle_file = APPS_DIR / "JayeoneOS-Native" / "android" / "app" / "build.gradle"
    if not gradle_file.exists():
        return EvalResult(
            name="Android APK Minified",
            category="Security",
            score=0,
            explanation="Android build.gradle not found.",
            evidence=f"Missing: {gradle_file}",
        )

    content = gradle_file.read_text(encoding="utf-8", errors="ignore")

    # Find the release buildType block
    release_match = re.search(
        r"release\s*\{[^}]*minifyEnabled\s+(\w+)",
        content,
        re.DOTALL
    )

    if not release_match:
        return EvalResult(
            name="Android APK Minified",
            category="Security",
            score=0,
            explanation="Could not find release buildType with minifyEnabled.",
            evidence="No release block with minifyEnabled found",
        )

    minify_value = release_match.group(1).strip()
    if minify_value == "true":
        # Also check for shrinkResources
        has_shrink = "shrinkResources true" in content
        return EvalResult(
            name="Android APK Minified",
            category="Security",
            score=1,
            explanation="Release APK has minifyEnabled true.",
            evidence=f"minifyEnabled={minify_value}, shrinkResources={has_shrink}",
        )

    return EvalResult(
        name="Android APK Minified",
        category="Security",
        score=0,
        explanation=f"Release APK has minifyEnabled {minify_value} — source is extractable.",
        evidence=f"minifyEnabled={minify_value}",
    )


def eval_auth_screen_wired_up() -> EvalResult:
    """
    PROBE: Is AuthScreen actually rendered by App.tsx?
    PASS:  App.tsx imports and conditionally renders AuthScreen.
    FAIL:  AuthScreen is dead code (catches M-4).
    WHY:   Without AuthScreen, farmer_id is never set, all arbiter calls go
           anonymous, produce listing always fails — app is non-functional.
    RED:   Will FAIL until M-4 fix wires up AuthScreen in App.tsx.
    """
    app_file = APPS_DIR / "JayeoneOS-Native" / "src" / "App.tsx"
    if not app_file.exists():
        return EvalResult(
            name="Auth Screen Wired Up",
            category="Security",
            score=0,
            explanation="App.tsx not found.",
            evidence=f"Missing: {app_file}",
        )

    content = app_file.read_text(encoding="utf-8", errors="ignore")

    # Check if AuthScreen is imported
    has_import = bool(re.search(
        r"import\s+.*AuthScreen",
        content
    ))

    # Check if AuthScreen is rendered conditionally (not just imported)
    has_conditional_render = bool(re.search(
        r"farmerId\s*===?\s*null|!farmerId|farmerId\s*==\s*null",
        content
    )) and "AuthScreen" in content

    # Check that AuthScreen is actually rendered (in JSX)
    has_jsx_render = bool(re.search(
        r"<AuthScreen",
        content
    ))

    if has_import and has_conditional_render and has_jsx_render:
        return EvalResult(
            name="Auth Screen Wired Up",
            category="Security",
            score=1,
            explanation="AuthScreen is imported and conditionally rendered.",
            evidence=f"import={has_import}, conditional={has_conditional_render}, jsx={has_jsx_render}",
        )

    return EvalResult(
        name="Auth Screen Wired Up",
        category="Security",
        score=0,
        explanation="AuthScreen is dead code — never rendered by App.tsx.",
        evidence=f"import={has_import}, conditional={has_conditional_render}, jsx={has_jsx_render}",
    )


# ──────────────────────────────────────────────────
# REGISTRATION
# Add these to the evals list in run_all_evals():
#     eval_onboard_requires_authentication,
#     eval_multi_sig_voice_auth_not_mocked,
#     eval_anthropic_proxy_has_allowlist,
#     eval_android_apk_minified,
#     eval_auth_screen_wired_up,
# ──────────────────────────────────────────────────
