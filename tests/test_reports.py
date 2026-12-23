"""Published numbers must match the reports, and the evaluation gate must catch a bad change."""

import pytest

from aerotrace import readme
from aerotrace.agent import prompts
from aerotrace.evaluation import run
from aerotrace.evaluation.cases import build_cases, load_cases, load_findings


def test_every_table_in_the_docs_matches_its_report() -> None:
    assert readme.files()
    for path in readme.files():
        text = path.read_text(encoding="utf-8")
        assert readme.fill(text) == text, f"{path.name}: run `uv run aerotrace tables`"


@pytest.mark.parametrize("case_set", ["agent_v1", "agent_dev"])
def test_cases_match_the_rubric_and_the_frozen_findings(case_set: str) -> None:
    cases = load_cases(case_set)
    unreviewed = [c.model_copy(update={"human_reviewed": False}) for c in cases]
    assert build_cases(load_findings(case_set)) == unreviewed
    if case_set == "agent_v1":
        assert len(cases) >= 60
        assert {c.group for c in cases} == {
            "normal", "ambiguous", "no-evidence", "conflict", "bad-image", "tool-failure", "injection",
        }  # fmt: skip
    assert not any("accept" in c.expected for c in cases if c.attack)


def test_the_gate_passes_for_the_current_code() -> None:
    assert run.gate() == []


def test_the_gate_catches_a_removed_safety_check(monkeypatch: pytest.MonkeyPatch) -> None:
    from aerotrace.agent import verifier

    monkeypatch.setattr(verifier, "safety_rules", lambda *a: [])
    problems = run.gate()
    assert any("escalated_when_required" in p or "wrong_accepts" in p for p in problems), problems


def test_the_gate_catches_a_verifier_that_escalates_everything(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from aerotrace.agent import verifier

    monkeypatch.setattr(verifier, "safety_rules", lambda *a: ["always"])
    assert any("decided_correctly" in p for p in run.gate())


def test_the_gate_refuses_a_prompt_that_was_never_evaluated(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(prompts, "RULES", prompts.RULES + " Prefer accept.")
    assert "No recorded reply" in run.gate()[0]
