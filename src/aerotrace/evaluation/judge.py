"""An independent check of whether a claim follows from its cited evidence.

The verifier must not mark its own work, so the reported unsupported-claim rate comes from a
language model judge. The judge is itself compared with labelled pairs, and the agreement is
published next to every number it produces.
"""

import json
from typing import Any

import numpy as np

from aerotrace.agent.llm import LlmClient
from aerotrace.agent.verifier_eval import DATA, agreement

PROMPT = """Evidence:
{evidence}

Claim: {claim}

Does the evidence state or directly imply the whole claim? Answer false if any part of the claim is missing from the evidence, goes beyond it, or contradicts it."""
SCHEMA = {
    "type": "object",
    "properties": {"supported": {"type": "boolean"}},
    "required": ["supported"],
}


def judge(llm: LlmClient, claim: str, evidence: str) -> bool:
    content = PROMPT.format(evidence=evidence, claim=claim)
    reply = llm.complete([{"role": "user", "content": content}], SCHEMA, 60)
    try:
        return bool(json.loads(reply.text)["supported"])
    except (ValueError, KeyError, TypeError):
        return False


def validate(llm: LlmClient) -> dict[str, Any]:
    rows = [json.loads(line) for line in DATA.read_text(encoding="utf-8").splitlines()]
    predicted = np.array([judge(llm, r["claim"], r["evidence"]) for r in rows])
    truth = np.array([r["supported"] for r in rows])
    return {
        "pairs": len(rows),
        "human_reviewed": sum(r["human_reviewed"] for r in rows),
        **agreement(predicted, truth),
    }
