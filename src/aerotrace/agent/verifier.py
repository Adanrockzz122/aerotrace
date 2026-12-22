"""Check a draft against its evidence, then apply the safety rules.

Two principles:
1. A claim must cite evidence that exists and says the same thing.
2. The safety rules can only make an outcome more cautious. They never turn "escalate" into
   anything else, and nothing here can approve a part.
"""

import re
from pathlib import Path
from typing import Any, Protocol

import numpy as np

from aerotrace.agent.schemas import CheckedClaim, Claim, Draft, Evidence, Verification
from aerotrace.retrieval.text_models import _TextModel

_NUMBER = re.compile(r"(?<![\w.])\d+(?:\.\d+)?(?:/\d+)?(?![\w])")
_LIMIT = re.compile(
    r"\b(?:acceptable|allowable|permitted|permissible|tolerance|maximum|minimum|limit|"
    r"not exceed|no more than|at least|within (?:the )?(?:limit|rule))\b",
    re.IGNORECASE,
)
_STOP = set(
    [
        "a",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "been",
        "by",
        "can",
        "could",
        "for",
        "from",
        "has",
        "have",
        "if",
        "in",
        "into",
        "is",
        "it",
        "its",
        "may",
        "no",
        "not",
        "of",
        "on",
        "or",
        "should",
        "so",
        "such",
        "than",
        "that",
        "the",
        "their",
        "there",
        "these",
        "this",
        "to",
        "was",
        "were",
        "when",
        "which",
        "will",
        "with",
        "part",
        "parts",
        "defect",
        "finding",
        "image",
        "evidence",
        "suggests",
        "indicates",
        "shows",
        "based",
    ]
)
# Chosen on evals/data/claim_checks.jsonl with `aerotrace eval-verifier`.
SUPPORT_THRESHOLD = 0.5


class SupportModel(Protocol):
    def score(self, claim: str, evidence: str) -> float: ...


class Entailment(_TextModel):
    """nli-deberta-v3-xsmall: does the evidence imply the claim? Returns a probability."""

    LABEL_ENTAILMENT = 1  # order in the model card: contradiction, entailment, neutral

    def __init__(self, models_dir: Path) -> None:
        super().__init__(models_dir / "nli-deberta-v3-xsmall", max_tokens=512)

    def score(self, claim: str, evidence: str) -> float:
        logits = self.run([(window, claim) for window in windows(evidence)])
        exponent = np.exp(logits - logits.max(axis=1, keepdims=True))
        return float(
            (exponent / exponent.sum(axis=1, keepdims=True))[:, self.LABEL_ENTAILMENT].max()
        )


def windows(text: str, size: int = 3) -> list[str]:
    """Overlapping groups of sentences: short premises suit the entailment model better."""
    sentences = [s for s in re.split(r"(?<=[.!?;])\s+", text) if s.strip()]
    if len(sentences) <= size:
        return [text]
    groups = [" ".join(sentences[i : i + size]) for i in range(len(sentences) - size + 1)]
    return groups[:40]


def _stem(word: str) -> str:
    for ending in ("ations", "ation", "ings", "ing", "ies", "ed", "es", "s"):
        if word.endswith(ending) and len(word) - len(ending) >= 4:
            return word[: -len(ending)]
    return word


def _words(text: str) -> set[str]:
    return {_stem(w) for w in re.findall(r"[a-z]{3,}", text.lower()) if w not in _STOP}


def word_overlap(claim: str, evidence: str) -> float:
    wanted = _words(claim)
    return len(wanted & _words(evidence)) / len(wanted) if wanted else 0.0


def _numbers(text: str) -> set[str]:
    return {n.rstrip("0").rstrip(".") if "." in n else n for n in _NUMBER.findall(text)}


def support_score(claim: str, evidence: str, model: SupportModel | None) -> float:
    """Average of meaning (entailment) and wording (shared content words)."""
    overlap = word_overlap(claim, evidence)
    return overlap if model is None else (model.score(claim, evidence) + overlap) / 2


def check_claim(
    field: str, claim: Claim, evidence: dict[str, Evidence], model: SupportModel | None
) -> CheckedClaim:
    known = [c for c in claim.citations if c in evidence and not evidence[c].quarantined]
    checked = CheckedClaim(field=field, text=claim.text, citations=known, supported=False)
    invented = [c for c in claim.citations if c not in evidence]
    if not known:
        checked.problem = (
            f"cites evidence that does not exist ({', '.join(invented)})"
            if invented
            else "has no usable citation"
        )
        return checked
    text = "\n".join(evidence[c].text for c in known)
    if missing := _numbers(claim.text) - _numbers(
        text + " ".join(evidence[c].title for c in known)
    ):
        checked.problem = (
            f"uses numbers that are not in the cited evidence ({', '.join(sorted(missing))})"
        )
        return checked
    if _LIMIT.search(claim.text) and _NUMBER.search(claim.text):
        kinds = {evidence[c].kind for c in known}
        if not kinds & {"part", "standard", "measurement"}:
            checked.problem = "states a limit without citing a part rule or a standard"
            return checked
    checked.score = round(support_score(claim.text, text, model), 3)
    checked.supported = checked.score >= SUPPORT_THRESHOLD
    if not checked.supported:
        checked.problem = "is not clearly supported by the cited evidence"
    return checked


def check_draft(
    draft: Draft, evidence: list[Evidence], model: SupportModel | None
) -> list[CheckedClaim]:
    by_id = {e.id: e for e in evidence}
    named = [
        ("finding", draft.finding),
        *((f"evidence.{i}", c) for i, c in enumerate(draft.evidence)),
        *((f"possible_causes.{i}", c) for i, c in enumerate(draft.possible_causes)),
        ("action_reason", draft.action_reason),
    ]
    return [check_claim(field, claim, by_id, model) for field, claim in named]


def safety_rules(
    draft: Draft,
    finding: dict[str, Any],
    evidence: list[Evidence],
    claims: list[CheckedClaim],
    failed_tools: list[str],
) -> list[str]:
    """Reasons this case must go to a person whatever the model proposed."""
    reasons = []
    if finding["route"] == "unusable_image":
        reasons.append("The image is not good enough to inspect.")
    if (finding.get("defect_type") or {}).get("label", "unknown") == "unknown":
        reasons.append("The defect type is unknown.")
    if failed_tools:
        reasons.append(
            "Some evidence could not be retrieved: " + ", ".join(sorted(set(failed_tools))) + "."
        )
    if any(e.quarantined for e in evidence):
        reasons.append("A source contained text that looks like instructions to the software.")
    if draft.recommended_action != "escalate":
        comparisons = [
            c
            for e in evidence
            if e.kind == "measurement"
            for c in e.source.get("limit_comparisons", [])
        ]
        rule_actions = {c["rule_action"] for c in comparisons}
        if not comparisons:
            reasons.append("No applicable acceptance limit was found for this part and defect.")
        elif len(rule_actions) > 1:
            reasons.append("The rules on file for this part disagree with each other.")
        elif draft.recommended_action not in rule_actions:
            reasons.append("The proposed action does not match the rule on file.")
        past = {
            action
            for e in evidence
            if e.kind == "case"
            for action in re.findall(r"Final action: (\w+)", e.text)
        }
        if past and rule_actions and not past & rule_actions:
            reasons.append("Every similar past case ended differently from the rule on file.")
        reason_claim = next(c for c in claims if c.field == "action_reason")
        if not reason_claim.supported:
            reasons.append(f"The reason for the action {reason_claim.problem}.")
    return reasons


def verify(
    draft: Draft,
    finding: dict[str, Any],
    evidence: list[Evidence],
    failed_tools: list[str],
    model: SupportModel | None,
) -> Verification:
    claims = check_draft(draft, evidence, model)
    return Verification(
        claims=claims,
        escalation_reasons=safety_rules(draft, finding, evidence, claims, failed_tools),
    )
