"""The investigation as an explicit state graph.

    plan -> gather -> draft -> verify -> (revise -> verify, at most once) -> finish

Any step can end early in `finish`, which then writes a cautious "escalate" report from whatever
is known. Steps, time and tokens are limited. State is saved after every step.
"""

import time
from collections.abc import Callable
from typing import Any

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph
from pydantic import BaseModel, ValidationError

from aerotrace.agent import evidence as ev
from aerotrace.agent import prompts
from aerotrace.agent.llm import LlmClient, LlmUnavailable, Messages
from aerotrace.agent.schemas import (
    AgentState,
    CheckedClaim,
    Claim,
    Draft,
    Evidence,
    Plan,
    Report,
    Verification,
)
from aerotrace.agent.toolbox import Toolbox, ToolFailure, call_with_retry
from aerotrace.agent.verifier import SupportModel, verify

EventSink = Callable[[str, str, dict[str, Any]], None]
MAX_TOOL_CALLS = 6
MAX_TOKENS = 24_000
TOOL_TIMEOUT_S = 15.0


class Investigator:
    def __init__(
        self,
        llm: LlmClient,
        toolbox: Toolbox,
        support_model: SupportModel | None,
        *,
        use_verifier: bool = True,
        time_limit_s: float = 180.0,
        seed: int = 0,
        checkpointer: BaseCheckpointSaver[Any] | None = None,
        on_event: EventSink | None = None,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self.llm = llm
        self.toolbox = toolbox
        self.support_model = support_model
        self.use_verifier = use_verifier
        self.time_limit_s = time_limit_s
        self.seed = seed
        self.clock = clock
        self.emit = on_event or (lambda step, summary, detail: None)
        self.graph = self._build().compile(checkpointer=checkpointer)

    def _build(self) -> "StateGraph[AgentState]":
        graph = StateGraph(AgentState)
        for name in ("plan", "gather", "draft", "verify", "revise", "finish"):
            graph.add_node(name, getattr(self, f"_{name}"))
        graph.add_edge(START, "plan")
        for step, following in (("plan", "gather"), ("gather", "draft"), ("revise", "verify")):
            graph.add_conditional_edges(
                step, self._continue_to(following), {following: following, "finish": "finish"}
            )
        after_draft = "verify" if self.use_verifier else "finish"
        graph.add_conditional_edges(
            "draft", self._continue_to(after_draft), {after_draft: after_draft, "finish": "finish"}
        )
        graph.add_conditional_edges(
            "verify", self._after_verify, {"revise": "revise", "finish": "finish"}
        )
        graph.add_edge("finish", END)
        return graph

    def run(self, inspection_id: str, part_number: str, thread_id: str | None = None) -> AgentState:
        """Start a run, or continue one that was interrupted after a saved step."""
        config: Any = {"recursion_limit": 12, "configurable": {"thread_id": thread_id or "local"}}
        if self.graph.checkpointer and self.graph.get_state(config).next:
            self.emit("resume", "Continuing from the last saved step", {})
            return self.graph.invoke(None, config)  # type: ignore[return-value]
        start: AgentState = {
            "inspection_id": inspection_id,
            "part_number": part_number,
            "started_at": self.clock(),
            "evidence": [],
            "tool_calls": [],
            "revisions": 0,
            "stop_reason": "",
            "usage": {"llm_calls": 0, "tokens_in": 0, "tokens_out": 0, "llm_ms": 0.0},
        }
        return self.graph.invoke(start, config)  # type: ignore[return-value]

    # Steps -------------------------------------------------------------------------------------

    def _plan(self, state: AgentState) -> AgentState:
        try:
            finding = call_with_retry(
                self.toolbox,
                "get_finding",
                {"inspection_id": state["inspection_id"]},
                TOOL_TIMEOUT_S,
            )
        except ToolFailure as error:
            return self._stop(state, f"The finding could not be read. {error}")
        first = ev.finding_evidence(finding)
        update: AgentState = {
            "finding": finding,
            "evidence": [first.model_dump()],
            "tool_calls": [{"tool": "get_finding", "ok": True}],
        }
        self.emit("finding", first.text, {})
        try:
            plan, usage = self._ask({**state, **update}, prompts.plan_messages(first), Plan)
        except (LlmUnavailable, ValidationError) as error:
            return {**update, **self._stop(state, _llm_problem(error))}
        chosen = self._clean_requests(plan)
        requests, added = _with_required(chosen, finding)
        self.emit("plan", plan.reasoning, {"requests": requests, "added_by_policy": added})
        return {
            **update,
            "plan": {"reasoning": plan.reasoning, "requests": requests, "chosen": chosen},
            "usage": usage,
        }

    def _gather(self, state: AgentState) -> AgentState:
        evidence = _load(state)
        calls = list(state["tool_calls"])
        finding = state["finding"]
        for request in state["plan"]["requests"]:
            if self._time_left(state) <= 0:
                return {
                    "evidence": _dump(evidence),
                    "tool_calls": calls,
                    **self._stop(state, "The time limit was reached while collecting evidence."),
                }
            tool = request["tool"]
            arguments = {
                "search_standards": {"query": request["query"], "limit": 3},
                "find_similar_cases": {
                    "category": finding["category"],
                    "defect_type": (finding.get("defect_type") or {}).get("label", "unknown"),
                    "area_percent": round(
                        sum(r["area_percent"] for r in finding.get("regions", [])), 3
                    ),
                },
                "get_part_info": {"part_number": state["part_number"]},
                "compare_regions": {"inspection_id": state["inspection_id"]},
            }[tool]
            timeout = min(TOOL_TIMEOUT_S, max(self._time_left(state), 0.1))
            try:
                result = call_with_retry(self.toolbox, tool, arguments, timeout)
            except ToolFailure as error:
                calls.append(
                    {"tool": tool, "arguments": arguments, "ok": False, "error": str(error)}
                )
                self.emit("tool", f"{tool} failed", {"arguments": arguments, "error": str(error)})
                continue
            found = ev.from_tool(tool, result, evidence)
            evidence += found
            calls.append({"tool": tool, "arguments": arguments, "ok": True})
            self.emit(
                "tool",
                f"{tool}: {len(found)} new item(s)",
                {
                    "arguments": arguments,
                    "evidence": [
                        {"id": e.id, "title": e.title, "quarantined": e.quarantined} for e in found
                    ],
                },
            )
        return {"evidence": _dump(evidence), "tool_calls": calls}

    def _draft(self, state: AgentState) -> AgentState:
        messages = prompts.draft_messages(_load(state), _failed(state))
        return self._write(state, messages, "draft", "Draft written")

    def _revise(self, state: AgentState) -> AgentState:
        problems = Verification(**state["verification"]).problems
        messages = prompts.revise_messages(_load(state), _failed(state), state["draft"], problems)
        update = self._write(state, messages, "revise", "Draft revised")
        return {**update, "revisions": state["revisions"] + 1}

    def _verify(self, state: AgentState) -> AgentState:
        result = verify(
            Draft(**state["draft"]),
            state["finding"],
            _load(state),
            _failed(state),
            self.support_model,
        )
        problems = result.problems
        self.emit(
            "verify",
            f"{len(result.claims) - len(problems)} of {len(result.claims)} claims supported",
            {
                "problems": [p.model_dump() for p in problems],
                "escalation_reasons": result.escalation_reasons,
            },
        )
        return {"verification": result.model_dump()}

    def _finish(self, state: AgentState) -> AgentState:
        report = build_report(state)
        self.emit(
            "finish",
            f"Draft ready for review: {report.recommended_action}",
            {"escalation_reasons": report.escalation_reasons},
        )
        return {"report": report.model_dump()}

    # Helpers -----------------------------------------------------------------------------------

    def _after_verify(self, state: AgentState) -> str:
        if state.get("stop_reason") or state["revisions"] >= 1:
            return "finish"
        return "revise" if Verification(**state["verification"]).problems else "finish"

    @staticmethod
    def _continue_to(step: str) -> Callable[[AgentState], str]:
        return lambda state: "finish" if state.get("stop_reason") else step

    def _write(self, state: AgentState, messages: Messages, step: str, summary: str) -> AgentState:
        try:
            draft, usage = self._ask(state, messages, Draft)
        except (LlmUnavailable, ValidationError) as error:
            return self._stop(state, _llm_problem(error))
        self.emit(step, f"{summary}: {draft.recommended_action}", {"draft": draft.model_dump()})
        return {"draft": draft.model_dump(), "usage": usage}

    def _ask[M: BaseModel](
        self, state: AgentState, messages: Messages, shape: type[M]
    ) -> tuple[M, dict[str, Any]]:
        """One model call, with one more try if the reply does not fit the schema."""
        usage = dict(state["usage"])
        for attempt in range(2):
            remaining = self._time_left(state)
            if remaining <= 0:
                raise LlmUnavailable("the time limit was reached")
            if usage["tokens_in"] + usage["tokens_out"] > MAX_TOKENS:
                raise LlmUnavailable("the token limit was reached")
            reply = self.llm.complete(
                messages, shape.model_json_schema(), remaining, self.seed + attempt
            )
            usage["llm_calls"] += 1
            usage["tokens_in"] += reply.tokens_in
            usage["tokens_out"] += reply.tokens_out
            usage["llm_ms"] = round(usage["llm_ms"] + reply.ms, 1)
            try:
                return shape.model_validate_json(reply.text), usage
            except ValidationError:
                if attempt == 1:
                    raise
        raise AssertionError("unreachable")

    def _time_left(self, state: AgentState) -> float:
        return self.time_limit_s - (self.clock() - state["started_at"])

    def _stop(self, state: AgentState, reason: str) -> AgentState:
        self.emit("stop", reason, {})
        return {"stop_reason": reason}

    @staticmethod
    def _clean_requests(plan: Plan) -> list[dict[str, str]]:
        """Drop repeats and empty searches, and respect the tool limit."""
        seen, kept = set(), []
        for request in plan.requests:
            query = " ".join(request.query.split()) if request.tool == "search_standards" else ""
            key = (request.tool, query.lower())
            if key in seen or (request.tool == "search_standards" and not query):
                continue
            seen.add(key)
            kept.append({"tool": request.tool, "query": query})
        return kept[:MAX_TOOL_CALLS]


def _with_required(
    chosen: list[dict[str, str]], finding: dict[str, Any]
) -> tuple[list[dict[str, str]], list[str]]:
    """The safety rules read this evidence, so code collects it even if the model forgets."""
    required = ["get_part_info"]
    if finding["route"] == "needs_investigation":
        required.append("compare_regions")
        if (finding.get("defect_type") or {}).get("label", "unknown") != "unknown":
            required.append("find_similar_cases")
    added = [tool for tool in required if all(r["tool"] != tool for r in chosen)]
    first = [{"tool": tool, "query": ""} for tool in added]
    return (first + chosen)[:MAX_TOOL_CALLS], added


def _llm_problem(error: Exception) -> str:
    if isinstance(error, ValidationError):
        return "The language model did not return a valid answer."
    return f"The language model was not available: {error}"


def _load(state: AgentState) -> list[Evidence]:
    return [Evidence(**e) for e in state["evidence"]]


def _dump(evidence: list[Evidence]) -> list[dict[str, Any]]:
    return [e.model_dump() for e in evidence]


def _failed(state: AgentState) -> list[str]:
    return [c["tool"] for c in state["tool_calls"] if not c["ok"]]


def confidence_of(finding: dict[str, Any]) -> dict[str, Any]:
    kind = finding.get("defect_type") or {}
    return {
        "p_value": finding.get("p_value"),
        "alpha": finding.get("alpha"),
        "calibration_size": finding.get("calibration_size"),
        "type_similarity": kind.get("similarity"),
        "type_runner_up": kind.get("runner_up"),
    }


def _reason_from_rule(evidence: list[Evidence], action: str) -> Claim:
    """Replace an unsupported reason with the comparison made by code, if there is one."""
    removed = "The drafted reason was not supported by the evidence, so it was removed."
    for item in evidence:
        for found in item.source.get("limit_comparisons", []):
            if found["rule_action"] == action:
                text = f"{removed} The rule check says: {found['rule']}"
                return Claim(text=text, citations=[item.id])
    return Claim(text=removed, citations=[])


def build_report(state: AgentState) -> Report:
    """Combine the draft, the vision result and the checks into what the reviewer sees."""
    evidence = _load(state) if state.get("evidence") else []
    finding = state.get("finding") or {}
    kind = (finding.get("defect_type") or {}).get("label", "unknown")
    stop = state.get("stop_reason", "")
    if stop or "draft" not in state:
        first = evidence[0].text if evidence else "The finding could not be read."
        return Report(
            finding=Claim(text=first, citations=["F1"] if evidence else []),
            suggested_defect_type=kind,
            confidence=confidence_of(finding),
            evidence=[],
            possible_causes=[],
            recommended_action="escalate",
            model_action=None,
            action_reason=Claim(text="The investigation could not be completed.", citations=[]),
            escalation_reasons=[stop or "No draft was produced."],
            unknowns=["Everything beyond the image finding."],
            citations=evidence,
        )
    draft = Draft(**state["draft"])
    keep: Callable[[str, Claim], bool] = lambda field, claim: True  # noqa: E731
    reasons: list[str] = []
    claims: dict[str, CheckedClaim] = {}
    if "verification" in state:
        verification = Verification(**state["verification"])
        reasons = verification.escalation_reasons
        claims = {c.field: c for c in verification.claims}
        keep = lambda field, claim: claims[field].supported  # noqa: E731

    def cleaned(field: str, claim: Claim) -> Claim:
        return Claim(
            text=claim.text,
            citations=claims[field].citations if field in claims else claim.citations,
        )

    finding_claim = cleaned("finding", draft.finding)
    if claims and not claims["finding"].supported and evidence:
        finding_claim = Claim(text=evidence[0].text, citations=["F1"])
    reason_claim = cleaned("action_reason", draft.action_reason)
    if claims and not claims["action_reason"].supported:
        reason_claim = _reason_from_rule(evidence, draft.recommended_action)
    return Report(
        finding=finding_claim,
        suggested_defect_type=kind,
        confidence=confidence_of(finding),
        evidence=[
            cleaned(f"evidence.{i}", c)
            for i, c in enumerate(draft.evidence)
            if keep(f"evidence.{i}", c)
        ],
        possible_causes=[
            cleaned(f"possible_causes.{i}", c)
            for i, c in enumerate(draft.possible_causes)
            if keep(f"possible_causes.{i}", c)
        ],
        recommended_action="escalate" if reasons else draft.recommended_action,
        model_action=draft.recommended_action,
        action_reason=reason_claim,
        escalation_reasons=reasons,
        unknowns=draft.unknowns,
        citations=evidence,
    )
