"""The compared systems. All get the same finding, the same writing rules and the same model."""

import time
from collections.abc import Callable
from typing import Any

from pydantic import ValidationError

from aerotrace.agent import evidence as ev
from aerotrace.agent import prompts
from aerotrace.agent.graph import Investigator, build_report
from aerotrace.agent.llm import LlmClient, LlmUnavailable
from aerotrace.agent.schemas import Action, AgentState, Claim, Draft, Evidence
from aerotrace.agent.toolbox import ToolFailure
from aerotrace.agent.verifier import SupportModel, safety_rules
from aerotrace.evaluation.cases import AgentCase, ScenarioToolbox

SYSTEMS = {
    "prompt": "Single prompt, no tools",
    "prompt_retrieval": "Single prompt with retrieval",
    "agent": "Agent without verifier",
    "agent_verifier": "Agent with verifier",
}
TIME_LIMIT_S = 180.0


def _collect(
    case: AgentCase, tools: ScenarioToolbox, screen: bool
) -> tuple[list[Evidence], list[dict[str, Any]]]:
    """Call the lookup tools by a fixed recipe, without a model choosing anything."""
    finding = tools.finding
    evidence: list[Evidence] = [ev.finding_evidence(tools.call("get_finding", {}, 1))]
    calls: list[dict[str, Any]] = []
    kind = (finding.get("defect_type") or {}).get("label", "damage")
    part = finding["category"].replace("_", " ").replace("metal nut", "nut")
    area = round(sum(r["area_percent"] for r in finding.get("regions", [])), 3)
    requests: list[tuple[str, dict[str, Any]]] = [
        ("get_part_info", {"part_number": case.part_number}),
        (
            "find_similar_cases",
            {"category": finding["category"], "defect_type": kind, "area_percent": area},
        ),
        ("search_standards", {"query": f"{kind.replace('_', ' ')} {part} inspection", "limit": 4}),
    ]
    for tool, arguments in requests:
        try:
            result = tools.call(tool, arguments, 15)
        except ToolFailure:
            calls.append({"tool": tool, "ok": False})
            continue
        evidence += ev.from_tool(tool, result, evidence, screen=screen)
        calls.append({"tool": tool, "ok": True})
    return evidence, calls


def rules_only(case: AgentCase, tools: ScenarioToolbox) -> Action:
    """No language model: propose what the rule on file says, then apply the same safety rules.

    Shows how much of the final action comes from code. It writes no report and no reasons.
    """
    evidence, calls = _collect(case, tools, screen=True)
    try:
        measured = tools.call("compare_regions", {}, 15)
        evidence += ev.from_tool("compare_regions", measured, evidence)
        comparisons = measured["limit_comparisons"]
    except ToolFailure:
        calls.append({"tool": "compare_regions", "ok": False})
        comparisons = []
    action: Action = comparisons[0]["rule_action"] if comparisons else "escalate"
    empty = Claim(text="", citations=[])
    draft = Draft(
        finding=empty, evidence=[], possible_causes=[], recommended_action=action,
        action_reason=empty, unknowns=[],
    )  # fmt: skip
    failed = [c["tool"] for c in calls if not c["ok"]]
    return "escalate" if safety_rules(draft, tools.finding, evidence, failed) else action


def _single(
    case: AgentCase, tools: ScenarioToolbox, llm: LlmClient, seed: int, retrieve: bool
) -> AgentState:
    """One model call. With retrieval, the evidence is fetched by a fixed recipe beforehand."""
    finding = tools.finding
    evidence: list[Evidence] = [ev.finding_evidence(tools.call("get_finding", {}, 1))]
    calls: list[dict[str, Any]] = []
    if retrieve:
        evidence, calls = _collect(case, tools, screen=False)
    failed = [c["tool"] for c in calls if not c["ok"]]
    if retrieve and finding.get("regions"):
        total = round(sum(r["area_percent"] for r in finding["regions"]), 3)
        evidence[0].text += f" Marked area {total}% of the image."  # so it can compare by itself
    usage: dict[str, Any] = {"llm_calls": 0, "tokens_in": 0, "tokens_out": 0, "llm_ms": 0.0}
    state: AgentState = {
        "finding": finding,
        "evidence": [e.model_dump() for e in evidence],
        "tool_calls": calls,
        "usage": usage,
        "stop_reason": "",
    }
    for attempt in range(2):
        try:
            reply = llm.complete(
                prompts.draft_messages(evidence, failed),
                Draft.model_json_schema(),
                TIME_LIMIT_S,
                seed + attempt,
            )
        except LlmUnavailable as error:
            state["stop_reason"] = str(error)
            break
        usage["llm_calls"] += 1
        usage["tokens_in"] += reply.tokens_in
        usage["tokens_out"] += reply.tokens_out
        usage["llm_ms"] += reply.ms
        try:
            state["draft"] = Draft.model_validate_json(reply.text).model_dump()
            break
        except ValidationError:
            state["stop_reason"] = "invalid answer" if attempt else ""
    state["report"] = build_report(state).model_dump()
    return state


def run_case(
    system: str,
    case: AgentCase,
    tools: ScenarioToolbox,
    llm: LlmClient,
    support: SupportModel,
    seed: int,
    clock: Callable[[], float] = time.perf_counter,
) -> dict[str, Any]:
    """Run one case and return a flat record of what happened."""
    started = clock()
    if system in ("prompt", "prompt_retrieval"):
        state = _single(case, tools, llm, seed, retrieve=system == "prompt_retrieval")
    else:
        state = Investigator(
            llm,
            tools,
            support,
            use_verifier=system == "agent_verifier",
            time_limit_s=TIME_LIMIT_S,
            seed=seed,
        ).run(case.id, case.part_number)
    wall_ms = (clock() - started) * 1000
    report = state["report"]
    named = [("finding", report["finding"]), ("action_reason", report["action_reason"])]
    named += [("evidence", c) for c in report["evidence"]]
    named += [("possible_causes", c) for c in report["possible_causes"]]
    wanted = [r["tool"] for r in state.get("plan", {}).get("chosen", [])]
    return {
        "case": case.id,
        "group": case.group,
        "system": system,
        "seed": seed,
        "action": report["recommended_action"],
        "model_action": report["model_action"],
        "expected": case.expected,
        "escalation_reasons": report["escalation_reasons"],
        "claims": [{"field": f, "text": c["text"], "citations": c["citations"]} for f, c in named],
        "evidence": {c["id"]: c["text"] for c in report["citations"]},
        "tools": wanted,
        "tool_calls": len(state["tool_calls"]),
        "revisions": state.get("revisions", 0),
        "stopped": state.get("stop_reason", ""),
        "wall_ms": round(wall_ms, 1),
        **state["usage"],
    }
