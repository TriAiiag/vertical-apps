"""Exercise the behavioral adapter against real pytest subprocesses."""

from textwrap import dedent

import pytest

import jayeon_evals_behavioral as adapter


@pytest.fixture
def run_case_file(tmp_path, monkeypatch):
    tests = tmp_path / "tests"
    tests.mkdir()
    monkeypatch.setattr(adapter, "_REPO_ROOT", tmp_path)
    monkeypatch.setattr(adapter, "_BEHAVIORAL_DIR", tmp_path)
    monkeypatch.delenv("JAYEON_SKIP_SERVER", raising=False)
    monkeypatch.delenv("JAYEON_INCLUDE_OPEN_FINDINGS", raising=False)

    def run(source, *, filename="test_gate.py", no_http=False):
        (tests / filename).write_text("import pytest\n" + dedent(source), encoding="utf-8")
        monkeypatch.setenv("JAYEON_SKIP_SERVER", "1" if no_http else "0")
        monkeypatch.setitem(adapter.BEHAVIORAL_EVALS, "regression", {
            "test_file": filename, "p0_id": "test", "category": "test",
        })
        return adapter.run_behavioral_eval("regression")

    return run


def cases(result):
    return {
        nodeid.split("::", 1)[1]: case
        for nodeid, case in result.report["cases"].items()
    }


def test_required_skip_does_not_pass_with_a_passing_case(run_case_file):
    result = run_case_file("""
        def test_pass():
            pass

        def test_skip():
            pytest.skip("required fixture unavailable")
    """, no_http=True)
    assert result.score == 0
    assert result.gate_passed is False
    assert result.report["pytest_exit"] == 0
    assert cases(result) == {
        "test_pass": {"outcome": "passed", "ran": True, "reason": None, "excluded": False},
        "test_skip": {"outcome": "skipped", "ran": True,
                      "reason": "required fixture unavailable", "excluded": False},
    }


def test_setup_error_blocks_even_with_a_passing_case(run_case_file):
    result = run_case_file("""
        @pytest.fixture
        def broken():
            raise RuntimeError("fixture setup broke")

        def test_pass():
            pass

        def test_error(broken):
            pass
    """)
    assert result.score == 0
    assert result.gate_passed is False
    assert result.report["pytest_exit"] == 1
    assert cases(result)["test_pass"]["outcome"] == "passed"
    assert cases(result)["test_error"]["outcome"] == "error"
    assert cases(result)["test_error"]["ran"] is False
    assert "fixture setup broke" in cases(result)["test_error"]["reason"]


def test_all_skips_and_empty_collection_block(run_case_file):
    result = run_case_file("""
        def test_skip():
            pytest.skip("no fixture")
    """)
    assert result.gate_passed is False
    assert result.report["pytest_exit"] == 0
    assert cases(result)["test_skip"]["outcome"] == "skipped"

    result = run_case_file("")
    assert result.gate_passed is False
    assert result.report["pytest_exit"] == 5
    assert result.report["selected"] == []
    assert cases(result) == {}


def test_optional_http_skip_stays_out_of_raw_pass_count(run_case_file):
    result = run_case_file("""
        @pytest.fixture
        def native_dev_url():
            raise RuntimeError("must not start HTTP fixture in the no-HTTP profile")

        def test_contract():
            pass

        def test_telugu_strings_render_in_html(native_dev_url):
            pass
    """, filename="test_I18N_1_initialization.py", no_http=True)
    assert result.gate_passed is True
    assert result.score == 0
    assert result.report["pytest_exit"] == 0
    assert cases(result)["test_contract"]["outcome"] == "passed"
    assert cases(result)["test_telugu_strings_render_in_html"] == {
        "outcome": "skipped", "ran": False, "reason": "no-http profile excludes this HTTP case",
        "excluded": True,
    }


def test_all_pass_and_assertion_mutation(run_case_file):
    source = """
        def test_other():
            pass

        def test_contract():
            assert 4 > 2
    """
    result = run_case_file(source)
    assert result.score == 1
    assert result.gate_passed is True
    assert result.report["pytest_exit"] == 0
    assert result.report["selected"] == list(result.report["cases"])
    assert [case["outcome"] for case in cases(result).values()] == ["passed", "passed"]

    mutated = run_case_file(source.replace("4 > 2", "4 > 20"))
    assert mutated.gate_passed is False
    assert mutated.score == 0
    assert mutated.report["pytest_exit"] == 1
    assert cases(mutated)["test_other"]["outcome"] == "passed"
    assert cases(mutated)["test_contract"]["outcome"] == "failed"


def test_identical_skip_text_does_not_make_an_unlisted_case_optional(run_case_file):
    result = run_case_file("""
        def test_contract():
            pass

        def test_language_selection_persisted():
            pytest.skip("no-http profile excludes this HTTP case")
    """, filename="test_I18N_1_initialization.py", no_http=True)
    assert result.gate_passed is False
    assert cases(result)["test_language_selection_persisted"]["excluded"] is False


def test_deselection_is_recorded_separately_from_skips(run_case_file, tmp_path):
    (tmp_path / "conftest.py").write_text("""
def pytest_configure(config):
    config.addinivalue_line("markers", "open_finding: known finding")
""", encoding="utf-8")
    result = run_case_file("""
        @pytest.mark.open_finding
        def test_open():
            pytest.fail("known finding")

        def test_contract():
            pass
    """)
    assert result.gate_passed is True
    assert result.score == 1
    assert len(result.report["selected"]) == 1
    assert result.report["deselected"] == ["tests/test_gate.py::test_open"]
    assert set(cases(result)) == {"test_contract"}


@pytest.mark.parametrize("payload", [None, "{", "{}", '{"selected": ["missing-phase"]}'])
def test_missing_or_invalid_report_blocks(tmp_path, monkeypatch, payload):
    test_file = tmp_path / "tests" / "test_gate.py"
    test_file.parent.mkdir()
    test_file.touch()
    monkeypatch.setattr(adapter, "_REPO_ROOT", tmp_path)
    monkeypatch.setattr(adapter, "_BEHAVIORAL_DIR", tmp_path)
    monkeypatch.setitem(adapter.BEHAVIORAL_EVALS, "regression", {
        "test_file": test_file.name, "p0_id": "test", "category": "test",
    })

    def broken_report(cmd, **kwargs):
        if payload is not None:
            from pathlib import Path
            Path(cmd[2]).write_text(payload, encoding="utf-8")
        return adapter.subprocess.CompletedProcess(cmd, 0, "1 PASSED", "")

    monkeypatch.setattr(adapter.subprocess, "run", broken_report)
    result = adapter.run_behavioral_eval("regression")
    assert result.gate_passed is False
    assert result.score == 0
    assert result.report is None
