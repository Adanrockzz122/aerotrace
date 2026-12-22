"""Stand-ins for the language model and the tools. Used only in tests."""

import json
from typing import Any

from aerotrace.agent.llm import LlmReply, LlmUnavailable, Messages
from aerotrace.agent.toolbox import ToolFailure

FINDING: dict[str, Any] = {
    "part_number": "MN-1042",
    "category": "metal_nut",
    "route": "needs_investigation",
    "quality": {"usable": True, "problems": []},
    "score": 0.71,
    "threshold": 0.55,
    "p_value": 0.016,
    "alpha": 0.05,
    "calibration_size": 60,
    "regions": [{"area_percent": 2.5, "length_px": 212.0}],
    "defect_type": {"label": "scratch", "similarity": 0.6, "runner_up": "color", "margin": 0.2},
    "model_version": "test",
}
RULE = (
    "Scratches covering up to 2.0% of the image area are accepted. Larger scratches go to rework."
)
PART: dict[str, Any] = {
    "part_number": "MN-1042",
    "name": "Lobed lock nut",
    "category": "metal_nut",
    "material": "carbon steel",
    "description": "Holds brackets.",
    "limits": [{"rule": RULE}],
    "synthetic": True,
}
COMPARISON: dict[str, Any] = {
    "defect_type": "scratch",
    "region_count": 1,
    "total_area_percent": 2.5,
    "largest_region_percent": 2.5,
    "longest_region_px": 212.0,
    "limit_comparisons": [
        {"rule": RULE, "limit_area_percent": 2.0, "result": "beyond", "rule_action": "rework"}
    ],
}
PASSAGE: dict[str, Any] = {
    "chunk_id": "doc:00000",
    "document": "DOC",
    "title": "Test handbook",
    "section": "Chapter 1 > Topic 0",
    "page_start": 1,
    "page_end": 1,
    "text": "Overtorque can cause failure of a bolt or nut from overstressing the threads.",
    "score": 1.0,
}
PAST: dict[str, Any] = {
    "case_number": "PC-001",
    "defect_type": "scratch",
    "summary": "Long scratch across the bearing face.",
    "cause": "Parts rubbed together in a bulk container.",
    "action": "rework",
    "area_percent": 2.4,
    "closed_on": "2025-01-01",
    "synthetic": True,
}


class FakeTools:
    def __init__(self, **changes: Any) -> None:
        self.results: dict[str, Any] = {
            "get_finding": FINDING,
            "get_part_info": PART,
            "compare_regions": COMPARISON,
            "search_standards": [PASSAGE],
            "find_similar_cases": [PAST],
            **changes,
        }
        self.calls: list[str] = []

    def call(self, tool: str, arguments: dict[str, Any], timeout: float) -> Any:
        self.calls.append(tool)
        result = self.results[tool]
        if isinstance(result, Exception):
            raise result
        return result


def plan(*tools: str) -> dict[str, Any]:
    names = tools or ("get_part_info", "compare_regions", "find_similar_cases", "search_standards")
    return {
        "reasoning": "Find the limits first.",
        "requests": [
            {"tool": t, "query": "nut torque failure" if t == "search_standards" else ""}
            for t in names
        ],
    }


def draft(action: str = "rework", **changes: Any) -> dict[str, Any]:
    return {
        "finding": {
            "text": "The anomaly score 0.71 is above the threshold 0.55 and the suggested defect type is scratch.",
            "citations": ["F1"],
        },
        "evidence": [
            {
                "text": "Scratches covering up to 2.0% of the image area are accepted.",
                "citations": ["P1"],
            }
        ],
        "possible_causes": [
            {"text": "Parts rubbed together in a bulk container.", "citations": ["C1"]}
        ],
        "recommended_action": action,
        "action_reason": {
            "text": "The finding is beyond the rule, so the rule's action is rework.",
            "citations": ["M1"],
        },
        "unknowns": ["The physical size of the scratch."],
        **changes,
    }


class FakeLlm:
    """Returns the given replies in order. An exception in the list is raised instead."""

    model = "fake"

    def __init__(self, *replies: Any) -> None:
        self.replies = list(replies)
        self.seen: list[Messages] = []

    def complete(
        self, messages: Messages, schema: dict[str, Any], timeout: float, seed: int = 0
    ) -> LlmReply:
        self.seen.append(messages)
        reply = self.replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        text = reply if isinstance(reply, str) else json.dumps(reply)
        return LlmReply(text=text, tokens_in=100, tokens_out=50, ms=1.0)


TOOL_DOWN = ToolFailure("tool took longer than 15 s")
LLM_DOWN = LlmUnavailable("ConnectError: refused")
