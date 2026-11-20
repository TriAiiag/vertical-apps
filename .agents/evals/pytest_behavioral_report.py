"""Record pytest's selected cases and phase outcomes in a subprocess."""

import json
import sys
from pathlib import Path


# Match the existing tests and their HTTP fixture. A new or changed case is
# required until the profile is deliberately updated.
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
PROFILE_SKIP_REASON = "no-http profile excludes this HTTP case"


def _reason(report):
    if isinstance(report.longrepr, tuple):
        return report.longrepr[2].removeprefix("Skipped: ")
    return getattr(getattr(report.longrepr, "reprcrash", None), "message", None) or (
        report.longreprtext or report.outcome
    )


def _case(phases, excluded):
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
                excluded=excluded and report.when == "setup" and reason == PROFILE_SKIP_REASON,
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
        self.excluded = set()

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

        if self.profile != "no-http":
            return
        for item in items:
            cases = NO_HTTP_CASES.get(item.path.name, {})
            fixture = cases.get(getattr(item, "originalname", None))
            if fixture in getattr(item, "fixturenames", ()):
                self.excluded.add(item.nodeid)
                item.add_marker(pytest.mark.skip(reason=PROFILE_SKIP_REASON))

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
                nodeid: _case(self.phases.get(nodeid, {}), nodeid in self.excluded)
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

