"""Record pytest's selected cases and phase outcomes in a subprocess."""

import json
import sys
from pathlib import Path


STATIC_ONLY = "static-only"
NO_HTTP_PG15 = "no-http+PG15"
FULL_HTTP = "full-http"

# The exact case suffix includes class names and parameter IDs where present.
# A renamed, newly parametrized, or rewired case stays required.
NO_HTTP_CASES = {
    "test_S1_admin_backdoor.py": {
        name: "api_client" for name in (
            "test_backdoor_password_rejected",
            "test_correct_password_authenticates",
            "test_session_cookie_uses_admin_prefix",
            "test_admin_endpoint_accepts_issued_cookie",
            "test_admin_endpoint_rejects_no_cookie",
            "test_admin_endpoint_rejects_tampered_cookie",
        )
    },
    "test_O7_webhook_fail_open.py": {
        name: "api_client" for name in (
            "test_webhook_for_missing_order_returns_200",
            "test_webhook_for_missing_order_does_not_create_dlq_entry",
            "test_webhook_returns_503_on_db_error",
            "test_dlq_entry_created_on_transient_error",
            "test_webhook_with_bad_signature_returns_403",
        )
    },
    "test_I18N_1_initialization.py": {
        "test_telugu_strings_render_in_html": "native_dev_url",
    },
}

PHASE4_DB_REASON = "Needs JAYEON_DATABASE_URL for live DB verification"
STATIC_DB_CASES = {
    "test_C2_negative_quantity.py": {
        "test_negative_quantity_does_not_inflate_stock",
        "test_valid_quantity_decrements_stock",
        *(f"test_invalid_quantity_rejected[qty={qty}]" for qty in (
            "-1", "-1_000_000", "0", "-0.5", "0.3-not-quarter-multiple",
            "0.1-not-quarter-multiple", "0.125-not-quarter-multiple",
        )),
        *(f"test_valid_fractional_quantity_accepted[qty={qty}]" for qty in (
            "0.25", "0.5", "0.75", "1.5", "2.25",
        )),
    },
    "test_L6_tcs_calculation.py": {
        "test_payouts_table_exists_in_db",
        "test_farmers_pan_column_exists_in_db",
        "test_payout_cron_calculates_tcs",
    },
    "test_DRIFT_checkout_contract.py": {
        "test_process_checkout_callable_with_app_signature",
        "test_checkout_idempotency_cache_writable",
    },
    "test_phase4_security.py": {"TestS2MissingRLS::test_rls_enabled_on_all_tables_live"},
    "test_release_escrow.py": {
        "test_t1_d1_window_multi_farmer_split_and_d2_gate",
        "test_t2_double_fire_idempotent",
        "test_t3_dispute_hold_resume_and_housekeeping",
        "test_t4_threshold_boundary",
        "test_t4_cod_orders_release_p0_3",
    },
}


def exclusion_for(profile, nodeid):
    path, _, name = nodeid.partition("::")
    file = Path(path).name
    if profile in (STATIC_ONLY, NO_HTTP_PG15):
        fixture = NO_HTTP_CASES.get(file, {}).get(name)
        if fixture:
            return fixture, "profile excludes this HTTP case"
    if profile == STATIC_ONLY and name in STATIC_DB_CASES.get(file, ()):
        fixture = None if file == "test_phase4_security.py" else "real_postgres"
        return fixture, "static-only profile excludes this DB case"
    return None


def _reason(report):
    if isinstance(report.longrepr, tuple):
        return report.longrepr[2].removeprefix("Skipped: ")
    return getattr(getattr(report.longrepr, "reprcrash", None), "message", None) or (
        report.longreprtext or report.outcome
    )


def _case(phases, exclusion_reason):
    call = phases.get("call")
    ran = call is not None
    for phase in ("setup", "teardown", "call"):
        report = phases.get(phase)
        if report is not None and report.failed:
            outcome = "failed" if phase == "call" else "error"
            return dict(outcome=outcome, ran=ran, reason=_reason(report), excluded=False)
    for report in phases.values():
        if report.skipped or hasattr(report, "wasxfail"):
            reason = (
                f"expected failure: {report.wasxfail}"
                if hasattr(report, "wasxfail") else _reason(report)
            )
            return dict(
                outcome="skipped", ran=ran, reason=reason,
                excluded=report.when == "setup" and reason == exclusion_reason,
            )
    if set(phases) == {"setup", "call", "teardown"} and all(r.passed for r in phases.values()):
        return dict(outcome="passed", ran=True, reason=None, excluded=False)
    return dict(outcome="not_run", ran=ran, reason="incomplete pytest phases", excluded=False)


class CaseReporter:
    def __init__(self, profile):
        self.profile = profile
        self.collected = []
        self.selected = []
        self.deselected = []
        self.collection_issues = []
        self.phases = {}
        self.exclusions = {}

    def pytest_itemcollected(self, item):
        self.collected.append(item.nodeid)

    def pytest_collection_finish(self, session):
        self.selected = [item.nodeid for item in session.items]

    def pytest_deselected(self, items):
        self.deselected.extend(item.nodeid for item in items)

    def pytest_collectreport(self, report):
        if not report.passed:
            self.collection_issues.append(f"{report.nodeid}: {_reason(report)}")

    def pytest_collection_modifyitems(self, items):
        import pytest

        for item in items:
            rule = exclusion_for(self.profile, item.nodeid)
            if rule is None:
                continue
            fixture, reason = rule
            if fixture is None:
                # The exact Phase 4 case checks the environment directly.
                if not any(mark.kwargs.get("reason") == PHASE4_DB_REASON
                           for mark in item.iter_markers("skipif")):
                    continue
            elif fixture not in getattr(item, "fixturenames", ()):
                continue
            self.exclusions[item.nodeid] = reason
            # Pytest reads skipif before skip. Prepend our reason ahead of the
            # Phase 4 case's source marker so the report has profile provenance.
            item.add_marker(pytest.mark.skipif(True, reason=reason), append=False)

    def pytest_runtest_logreport(self, report):
        self.phases.setdefault(report.nodeid, {})[report.when] = report

    def report(self, exit_code):
        return {
            "profile": self.profile,
            "pytest_exit": int(exit_code),
            "collected": self.collected,
            "selected": self.selected,
            "deselected": self.deselected,
            "collection_issues": self.collection_issues,
            "cases": {
                nodeid: _case(self.phases.get(nodeid, {}), self.exclusions.get(nodeid))
                for nodeid in self.selected
            },
        }


if __name__ == "__main__":
    import pytest

    report_path, profile, *pytest_args = sys.argv[1:]
    reporter = CaseReporter(profile)
    exit_code = pytest.main(pytest_args, plugins=[reporter])
    Path(report_path).write_text(json.dumps(reporter.report(exit_code)), encoding="utf-8")
    sys.exit(exit_code)

