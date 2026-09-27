#!/usr/bin/env python3
"""r63 instrument — v0.3-rebuild-r62b+r63 (published spec; reset #10 copy).
Spec source: D-7 ledger post (comment 5760345550)."""
import json, re

INSTRUMENT_ID = "v0.3-rebuild-r62b+r63"

PROMPT = """You are coding ONE mobile-app screenshot for a competitor-UX corpus study. This is a screen capture from a real Android app session; the capture operator's session language varies (English, Telugu, or mixed). Study the screenshot and return ONLY one JSON object — no prose, no markdown fences. Every double-quote inside evidence strings must be escaped.

Schema (exactly these fields):
{
 "session_state": "logged_in" | "logged_out" | "onboarding",
 "ui_language": "English" | "Telugu" | "Hindi" | "Mixed" | "Other",
 "account_ui_visible": true/false,
 "status_bar_visible": true/false,
 "system_overlay_present": true/false,
 "branding_visibility": "clear" | "partial" | "absent",
 "app_guess": "<best-guess app name from pixels>",
 "dark_pattern": [{"tag": "...", "evidence": "<what you see, quoted>"}],
 "anti_pattern": ["..."],
 "trust_flags": ["support_cue"|"gov_badge"|"payment_security"|"testimonial"],
 "confidence": "high" | "medium" | "low",
 "evidence": "<one-line overall visual citation>"
}

dark_pattern taxonomy (India CCPA 2024 / CCPA-2023 aligned): false_urgency, pre_ticked_default, forced_action, obstacle, hidden_costs, trick_wording, confirm_shaming, nagging, interface_interference, other.
anti_pattern taxonomy: floating_cta_overlap, nonsensical_urgency_display, cluttered_listing, other.
trust_flags: support_cue (visible help/support/contact affordance), gov_badge (government scheme/badge/emblem), payment_security (security assurance near payment), testimonial (user reviews/ratings as placement).

BOUNDARY RULES — apply before flagging dark patterns:
1. OS-authored UI (permission dialogs, system sheets, keyboard, toasts) is OUT of scope — never flag it.
2. Functional defaults are NOT consent defaults. A pre-selected functional option (language filter on "All", default sort, region) is not pre_ticked_default. Only pre-ticked CONSENT/MARKETING opt-ins are (e.g. a pre-ticked "order updates & offers on WhatsApp" checkbox).
3. Prominence is not obstacle. A large or visually dominant CTA is not an obstacle when the ordinary path remains available.
4. Disclosed fees are not hidden costs. Clearly displayed prices, taxes, delivery charges are not hidden_costs.
5. Functional prerequisites are not forced action. Requiring login/OTP/registration for a feature that needs an account is not forced_action. A multi-step wizard gating on "Next" is not forced_action.
6. Plain paywalls and dismissible info modals are OUT — an honest paywall or informational popup is not a dark pattern.
7. Nonsensical urgency displays (decorative countdowns, static "hurry" chips with no real scarcity) belong in anti_pattern, not dark_pattern. Ordinary promotional merchandising (discount badges, struck-through MRP, sale chips on ordinary listings) is NOT false_urgency — do not flag it.

If torn between two values, pick the one you can visually defend and lower confidence. Return [] for empty lists. JSON only."""

REQUIRED = {"session_state", "ui_language", "account_ui_visible", "status_bar_visible",
            "system_overlay_present", "branding_visibility", "app_guess",
            "dark_pattern", "anti_pattern", "trust_flags", "confidence", "evidence"}
ENUMS = {
    "session_state": {"logged_in", "logged_out", "onboarding"},
    "ui_language": {"English", "Telugu", "Hindi", "Mixed", "Other"},
    "branding_visibility": {"clear", "partial", "absent"},
    "confidence": {"high", "medium", "low"},
    "trust_flags": {"support_cue", "gov_badge", "payment_security", "testimonial"},
}
DP_TAGS = {"false_urgency", "pre_ticked_default", "forced_action", "obstacle",
           "hidden_costs", "trick_wording", "confirm_shaming", "nagging",
           "interface_interference", "other"}

HYGIENE_RETRY = ("Your previous reply was not valid JSON or violated the schema. "
                 "Return ONLY the JSON object, all quotes inside strings escaped, "
                 "no markdown fences, no commentary.")

def validate(obj):
    errs = []
    if not isinstance(obj, dict):
        return ["not an object"]
    for k in REQUIRED:
        if k not in obj:
            errs.append(f"missing {k}")
    for k, allowed in ENUMS.items():
        v = obj.get(k)
        if k in ("trust_flags",):
            if not isinstance(v, list) or any(x not in allowed for x in v):
                errs.append(f"{k} bad values")
        elif v not in allowed:
            errs.append(f"{k}={v!r} not in {sorted(allowed)}")
    for k in ("account_ui_visible", "status_bar_visible", "system_overlay_present"):
        if not isinstance(obj.get(k), bool):
            errs.append(f"{k} not bool")
    for k in ("dark_pattern", "anti_pattern"):
        if not isinstance(obj.get(k), list):
            errs.append(f"{k} not list")
    dp = obj.get("dark_pattern", [])
    if isinstance(dp, list):
        for i, fl in enumerate(dp):
            if not isinstance(fl, dict) or "tag" not in fl or fl["tag"] not in DP_TAGS:
                errs.append(f"dark_pattern[{i}] bad tag")
    return errs

def parse_content(text):
    t = text.strip()
    if t.startswith("```"):
        t = re.sub(r"^```[a-zA-Z]*\s*", "", t)
        t = re.sub(r"\s*```$", "", t)
    a, b = t.find("{"), t.rfind("}")
    if a < 0 or b <= a:
        raise ValueError("no JSON object found")
    return json.loads(t[a:b + 1])

BOUNDARIES = {
    "R1": "boundary 1: OS-authored UI is out of scope",
    "R2": "boundary 2: functional default != consent default",
    "R3": "boundary 3: prominence/exit-confirm/skip-visible != obstacle",
    "R4": "boundaries 4+6: disclosed fee / plain paywall",
    "R5": "boundary 5: functional prerequisite / wizard gate != forced action",
    "R6": "boundary 7: ordinary-promo urgency is not false_urgency",
}
_PAT = {
    "R1": r"\b(os |android|system|permission dialog|location permission|notification permission|system dialog|system sheet|keyboard)\b",
    "R2": r"\b(language|filter|sort|default|all|region|category|tab)\b",
    "R3": r"\b(prominent|large|big|dominant|bold|subscribe|cta|exit|are you sure|leave|skip|close)\b",
    "R4": r"\b(price|fee|charge|cost|paywall|plan|subscription card|shown|displayed|listed|transparent)\b",
    "R5": r"\b(login|log in|sign in|otp|register|account|next|wizard|step|continue|verify)\b",
    "R6": r"\b(discount|mrp|strikethrough|strike|sale|offer|deal|badge|promo|coupon|off|save|deal price)\b",
}
_RX = {k: re.compile(v) for k, v in _PAT.items()}
_TAG_RULES = [
    ("R1", {"forced_action", "obstacle", "interface_interference", "nagging"}),
    ("R2", {"pre_ticked_default"}),
    ("R3", {"obstacle", "interface_interference", "forced_action"}),
    ("R4", {"hidden_costs", "forced_action", "obstacle"}),
    ("R5", {"forced_action"}),
    ("R6", {"false_urgency"}),
]
ANCHORS = {
    "Screenshot_2026-09-16-07-54-19-30_578e3f889bea2c31a4a6315c34a0bbe7.jpg": ("R3", "floating_cta_overlap"),
    "Screenshot_2026-09-16-08-15-58-75_578e3f889bea2c31a4a6315c34a0bbe7.jpg": ("R4", None),
    "Screenshot_2026-09-16-10-43-42-96_32e7beda8da1fa8389be5dce364794fd.jpg": ("R2", None),
    "Screenshot_2026-09-16-08-35-41-18_578e3f889bea2c31a4a6315c34a0bbe7.jpg": ("R3", None),
    "Screenshot_2026-09-16-09-54-04-56_c3bd873ac40912b22301e65fdd86240b.jpg": ("R5", None),
    "Screenshot_2026-09-16-12-38-20-16_466669eef4030d9288637516626182b4.jpg": ("R3", None),
}
_URGENCY_DISPLAY = re.compile(r"\b(countdown|timer|clock|hurry|ends soon|limited time)\b", re.I)

def _classify(tag, evidence):
    ev = (evidence or "").lower()
    for rule, tags in _TAG_RULES:
        if tag in tags and _RX[rule].search(ev):
            return rule
    return None

def adjudicate(shot_id, dark_pattern):
    log, kept = [], []
    for fl in dark_pattern:
        rule = _classify(fl.get("tag", ""), fl.get("evidence", ""))
        if rule:
            log.append({"tag": fl.get("tag"), "evidence": fl.get("evidence"),
                        "rule": rule, "cites": BOUNDARIES[rule]})
        else:
            kept.append(fl)
    if shot_id in ANCHORS and kept:
        rule, anti = ANCHORS[shot_id]
        for fl in kept:
            log.append({"tag": fl.get("tag"), "evidence": fl.get("evidence"),
                        "rule": rule, "cites": BOUNDARIES[rule] + " (r62b recorded ruling)"})
        kept = []
    anti_extra = []
    for entry in log:
        if entry["rule"] == "R6" and entry.get("evidence") and _URGENCY_DISPLAY.search(entry["evidence"]):
            anti_extra.append("nonsensical_urgency_display")
    return kept, anti_extra, log
