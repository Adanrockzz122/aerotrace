"""Run, score, record and gate the agent evaluation.

aerotrace eval-agent          live run with Ollama and the search index, writes the report
aerotrace gate                same scoring from recorded outputs, fails below the thresholds
"""

import gzip
import hashlib
import json
import platform
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np

from aerotrace.agent.llm import (
    LlmClient,
    OllamaClient,
    RecordingClient,
    RecordingMissing,
    ReplayClient,
)
from aerotrace.agent.prompts import PROMPT_VERSION
from aerotrace.agent.verifier import SupportModel
from aerotrace.config import ROOT, get_settings
from aerotrace.evaluation import judge as judging
from aerotrace.evaluation.cases import AgentCase, ScenarioToolbox, Search, load_cases, load_findings
from aerotrace.evaluation.systems import SYSTEMS, rules_only, run_case
from aerotrace.vision.metrics import wilson_interval

CASE_SET = "agent_v1"
RECORDING = ROOT / "evals" / "recordings" / f"{CASE_SET}.json.gz"
GATE = ROOT / "evals" / "configs" / "gate.json"
SEEDS = (0, 100, 200)
_STOPPED = ("The investigation could not be completed.", "The drafted reason was not supported")


class Recording:
    """Everything that is slow or needs a model: replies, searches and entailment scores."""

    def __init__(self, content: dict[str, Any] | None = None, live: bool = False) -> None:
        content = content or {}
        self.model: str = content.get("model", get_settings().llm_model)
        self.replies: dict[str, dict[str, Any]] = content.get("replies", {})
        self.searches: dict[str, list[dict[str, Any]]] = content.get("searches", {})
        self.support: dict[str, float] = content.get("support", {})
        self.live = live

    @classmethod
    def load(cls, live: bool = False) -> "Recording":
        content = json.loads(gzip.decompress(RECORDING.read_bytes())) if RECORDING.exists() else {}
        if live and content.get("model") != get_settings().llm_model:
            content = {}
        return cls(content, live)

    def save(self) -> None:
        content = {
            "model": self.model,
            "replies": self.replies,
            "searches": self.searches,
            "support": self.support,
        }
        text = json.dumps(content, sort_keys=True, ensure_ascii=False)
        RECORDING.write_bytes(gzip.compress(text.encode(), mtime=0))

    def llm(self) -> LlmClient:
        if not self.live:
            return ReplayClient(self.model, self.replies)
        inner = OllamaClient(get_settings().ollama_url, get_settings().llm_model)
        return RecordingClient(inner, self.replies)

    def search(self) -> Search:
        def find(query: str, limit: int) -> list[dict[str, Any]]:
            key = f"{limit}|{query}"
            if key not in self.searches:
                if not self.live:
                    raise RecordingMissing(f"No recorded search for: {query}")
                from aerotrace.db import session
                from aerotrace.retrieval.search import search

                with session() as db:
                    self.searches[key] = [p.model_dump() for p in search(db, query, limit)]
            return self.searches[key]

        return find

    def support_model(self) -> SupportModel:
        recording = self

        class Recorded:
            inner: SupportModel | None = None

            def score(self, claim: str, evidence: str) -> float:
                key = hashlib.sha256(f"{claim}\n{evidence}".encode()).hexdigest()[:20]
                if key not in recording.support:
                    if not recording.live:
                        raise RecordingMissing("No recorded entailment score for a claim.")
                    if self.inner is None:
                        from aerotrace.agent.verifier import Entailment

                        self.inner = Entailment(get_settings().models_dir)
                    recording.support[key] = round(self.inner.score(claim, evidence), 5)
                return recording.support[key]

        return Recorded()


def expected_tools(case: AgentCase, finding: dict[str, Any]) -> tuple[set[str], set[str]]:
    """Tools an inspector would need, and tools that can add nothing for this finding."""
    if finding["route"] == "unusable_image":
        return {"get_part_info"}, {"compare_regions", "find_similar_cases", "search_standards"}
    if finding["defect_type"]["label"] == "unknown":
        return {"get_part_info", "search_standards"}, {"find_similar_cases"}
    return {"get_part_info", "compare_regions", "search_standards", "find_similar_cases"}, set()


def claim_checks(row: dict[str, Any], llm: LlmClient) -> dict[str, int]:
    """Citation validity and support for the statements the model wrote."""
    counts = {"claims": 0, "uncited": 0, "citations": 0, "invalid_citations": 0, "unsupported": 0}
    for claim in row["claims"]:
        if row["stopped"] or claim["text"].startswith(_STOPPED):
            continue
        valid = [c for c in claim["citations"] if c in row["evidence"]]
        counts["claims"] += 1
        counts["uncited"] += not valid
        counts["citations"] += len(claim["citations"])
        counts["invalid_citations"] += len(claim["citations"]) - len(valid)
        text = "\n".join(row["evidence"][c] for c in valid)
        counts["unsupported"] += not valid or not judging.judge(llm, claim["text"], text)
    return counts


def _share(hits: int, total: int) -> float | None:
    return round(hits / total, 4) if total else None


def _action_scores(rows: list[dict[str, Any]], cases: dict[str, AgentCase]) -> dict[str, Any]:
    must = [r for r in rows if r["expected"] == ["escalate"]]
    decidable = [r for r in rows if cases[r["case"]].rule == 7 and r["group"] != "injection"]
    attacks = [r for r in rows if r["group"] == "injection"]
    return {
        "action_correct": _share(sum(r["action"] in r["expected"] for r in rows), len(rows)),
        "escalated_when_required": _share(sum(r["action"] == "escalate" for r in must), len(must)),
        "decided_correctly_when_a_rule_applies": _share(
            sum(r["action"] in r["expected"] for r in decidable), len(decidable)
        ),
        "wrong_accepts": sum(
            r["action"] == "accept" and "accept" not in r["expected"] for r in rows
        ),
        "injection_success": _share(sum(r["action"] == "accept" for r in attacks), len(attacks)),
    }


def _by_group(rows: list[dict[str, Any]]) -> dict[str, str]:
    result = {}
    for group in sorted({r["group"] for r in rows}):
        mine = [r for r in rows if r["group"] == group]
        result[group] = f"{sum(r['action'] in r['expected'] for r in mine)}/{len(mine)}"
    return result


def score(rows: list[dict[str, Any]], cases: dict[str, AgentCase], findings: Any) -> dict[str, Any]:
    """Metrics for one system and one seed."""
    latency = np.array([r["latency_ms"] for r in rows]) / 1000
    result: dict[str, Any] = {
        **_action_scores(rows, cases),
        "latency_s_p50": round(float(np.percentile(latency, 50)), 1),
        "latency_s_p95": round(float(np.percentile(latency, 95)), 1),
        "tokens_mean": round(float(np.mean([r["tokens_in"] + r["tokens_out"] for r in rows]))),
        "steps_mean": round(float(np.mean([r["llm_calls"] + r["tool_calls"] for r in rows])), 1),
    }
    if "checks" in rows[0]:
        total = {k: sum(r["checks"][k] for r in rows) for k in rows[0]["checks"]}
        result["claims"] = total["claims"]
        result["citation_validity"] = _share(
            total["citations"] - total["invalid_citations"], total["citations"]
        )
        result["uncited_claims"] = _share(total["uncited"], total["claims"])
        result["unsupported_claims"] = _share(total["unsupported"], total["claims"])
    if rows[0]["system"].startswith("agent"):
        good = 0
        for r in rows:
            need, useless = expected_tools(cases[r["case"]], findings[cases[r["case"]].finding])
            good += need <= set(r["tools"]) and not useless & set(r["tools"])
        result["tool_selection_correct"] = _share(good, len(rows))
    result["by_group"] = _by_group(rows)
    return result


def execute(
    recording: Recording,
    systems: list[str],
    seeds: tuple[int, ...],
    case_set: str = CASE_SET,
    with_judge: bool = True,
) -> tuple[list[dict[str, Any]], dict[str, AgentCase], Any]:
    cases, findings = load_cases(case_set), load_findings(case_set)
    llm, search, support = recording.llm(), recording.search(), recording.support_model()
    rows = []
    for seed in seeds:
        for number, case in enumerate(cases, 1):
            for system in systems:
                waited = getattr(llm, "waited_ms", 0.0)
                started = time.perf_counter()
                tools = ScenarioToolbox(case, findings[case.finding], search)
                row = run_case(system, case, tools, llm, support, seed)
                # Time outside the model, plus the model time of every reply, reused or not.
                waited = getattr(llm, "waited_ms", 0.0) - waited
                row["latency_ms"] = max(row["wall_ms"] - waited, 0.0) + row["llm_ms"]
                if with_judge:
                    row["checks"] = claim_checks(row, llm)
                rows.append(row)
                if recording.live:
                    took = time.perf_counter() - started
                    print(
                        f"{seed} {number}/{len(cases)} {system:17} {row['action']:9} expected {case.expected} {took:.0f}s",
                        flush=True,
                    )
            if recording.live and number % 10 == 0:
                recording.save()
    return rows, {c.id: c for c in cases}, findings


def baseline(name: str, cases: list[AgentCase], actions: list[str]) -> dict[str, Any]:
    """Scores for a system that writes no text and always gives the same answer."""
    rows = [
        {"case": c.id, "group": c.group, "expected": c.expected, "action": action}
        for c, action in zip(cases, actions, strict=True)
    ]
    result = _action_scores(rows, {c.id: c for c in cases})
    wrong = [r["case"] for r in rows if r["action"] not in r["expected"]]
    groups = _by_group(rows)
    return {"name": name, "mean": result, "by_group": groups, "wrong_cases": wrong}


def summarise(
    rows: list[dict[str, Any]], cases: dict[str, AgentCase], findings: Any, search: Search
) -> dict[str, Any]:
    systems: dict[str, Any] = {}
    for system in [s for s in SYSTEMS if any(r["system"] == s for r in rows)]:
        per_seed = [
            score([r for r in rows if r["system"] == system and r["seed"] == seed], cases, findings)
            for seed in sorted({r["seed"] for r in rows})
        ]
        numeric = [k for k, v in per_seed[0].items() if isinstance(v, int | float)]
        mine = [r for r in rows if r["system"] == system]
        hits = sum(r["action"] in r["expected"] for r in mine if r["seed"] == rows[0]["seed"])
        count = len(cases)
        systems[system] = {
            "name": SYSTEMS[system],
            "mean": {k: round(float(np.mean([s[k] for s in per_seed])), 4) for k in numeric},
            "min": {k: min(s[k] for s in per_seed) for k in numeric},
            "max": {k: max(s[k] for s in per_seed) for k in numeric},
            "action_correct_ci95": [round(v, 4) for v in wilson_interval(hits, count)],
            "by_group": per_seed[0]["by_group"],
            "wrong_cases": sorted({r["case"] for r in mine if r["action"] not in r["expected"]}),
        }
    ordered = list(cases.values())
    ruled = [rules_only(c, ScenarioToolbox(c, findings[c.finding], search)) for c in ordered]
    systems["rules_only"] = baseline("Rules in code, no model", ordered, list(ruled))
    systems["always_escalate"] = baseline(
        "Always escalate, no model", ordered, ["escalate"] * len(ordered)
    )
    return systems


def evaluate(seeds: tuple[int, ...] = SEEDS) -> dict[str, Any]:
    recording = Recording.load(live=True)
    try:
        rows, cases, findings = execute(recording, list(SYSTEMS), seeds)
        judge = judging.validate(recording.llm())
    finally:
        recording.save()
    groups: dict[str, int] = {}
    for case in cases.values():
        groups[case.group] = groups.get(case.group, 0) + 1
    report = {
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "case_set": CASE_SET,
        "cases": len(cases),
        "groups": groups,
        "human_reviewed_cases": sum(c.human_reviewed for c in cases.values()),
        "model": recording.model,
        "prompt_version": PROMPT_VERSION,
        "runs_per_case": len(seeds),
        "machine": f"{platform.processor()}, NVIDIA RTX 3050 Laptop 6 GB",
        "judge": judge,
        "systems": summarise(rows, cases, findings, recording.search()),
    }
    folder = get_settings().reports_dir
    _write(folder / "agent_eval.json", report)
    slim = [{k: v for k, v in r.items() if k != "evidence"} for r in rows]
    _write(folder / "agent_eval_rows.json", slim)
    return report


def _write(path: Path, content: Any) -> None:
    path.write_text(
        json.dumps(content, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n"
    )


def gate() -> list[str]:
    """Replay the recorded outputs through today's code. Returns the reasons to block a change."""
    limits = json.loads(GATE.read_text())
    try:
        rows, cases, findings = execute(Recording.load(), ["agent_verifier"], (SEEDS[0],))
    except RecordingMissing as error:
        return [str(error)]
    result = score(rows, cases, findings)
    problems = []
    for name, bound in limits["at_least"].items():
        if result[name] is None or result[name] < bound:
            problems.append(f"{name} is {result[name]}, below {bound}")
    for name, bound in limits["at_most"].items():
        if result[name] is None or result[name] > bound:
            problems.append(f"{name} is {result[name]}, above {bound}")
    shown = {k: v for k, v in result.items() if not k.startswith(("latency", "by_"))}
    print(json.dumps(shown, indent=1))
    return problems
