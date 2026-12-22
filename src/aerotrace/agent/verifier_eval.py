"""How often does the claim checker agree with labelled claim and evidence pairs?

The threshold is chosen on one half of the evidence texts and scored on the other half.
"""

import json
from typing import Any

import numpy as np

from aerotrace.agent import verifier
from aerotrace.agent.schemas import Claim, Evidence
from aerotrace.config import ROOT, get_settings

DATA = ROOT / "evals" / "data" / "claim_checks.jsonl"


def scores(rows: list[dict[str, Any]], checker: str, model: verifier.SupportModel) -> np.ndarray:
    """0 for a claim that fails the citation or number checks, else its support score."""
    found = []
    for row in rows:
        text = row["evidence"]
        if checker == "word overlap":
            found.append(verifier.word_overlap(row["claim"], text))
        elif checker == "entailment":
            found.append(model.score(row["claim"], text))
        else:
            evidence = {"S1": Evidence(id="S1", kind="standard", title="", text=text)}
            claim = Claim(text=row["claim"], citations=["S1"])
            found.append(verifier.check_claim("evidence.0", claim, evidence, model).score or 0.0)
    return np.array(found)


def agreement(predicted: np.ndarray, truth: np.ndarray) -> dict[str, float]:
    observed = float(np.mean(predicted == truth))
    chance = float(predicted.mean() * truth.mean() + (1 - predicted.mean()) * (1 - truth.mean()))
    return {
        "accuracy": round(observed, 4),
        "cohen_kappa": round((observed - chance) / (1 - chance), 4) if chance < 1 else 0.0,
        "supported_claims_kept": round(float(predicted[truth].mean()), 4),
        "unsupported_claims_caught": round(float((~predicted[~truth]).mean()), 4),
    }


def run() -> dict[str, Any]:
    rows = [json.loads(line) for line in DATA.read_text(encoding="utf-8").splitlines()]
    model = verifier.Entailment(get_settings().models_dir)
    truth = np.array([r["supported"] for r in rows])
    tune = np.array([r["split"] == "tune" for r in rows])
    report: dict[str, Any] = {
        "pairs": len(rows),
        "held_out_pairs": int((~tune).sum()),
        "human_reviewed": sum(r["human_reviewed"] for r in rows),
        "threshold_in_use": verifier.SUPPORT_THRESHOLD,
        "checkers": {},
    }
    candidates = np.arange(0.2, 0.86, 0.05)
    for checker in ("word overlap", "entailment", "combined (in use)"):
        values = scores(rows, checker, model)
        balanced = [
            np.mean(values[tune & truth] >= t) + np.mean(values[tune & ~truth] < t)
            for t in candidates
        ]
        # On a tie take the strictest threshold: keeping a wrong claim is the worse mistake.
        best = round(float(candidates[np.flatnonzero(np.isclose(balanced, max(balanced)))[-1]]), 2)
        limit = verifier.SUPPORT_THRESHOLD if checker.startswith("combined") else best
        report["checkers"][checker] = {
            "best_threshold_on_tune": best,
            "threshold": limit,
            "tune": agreement(values[tune] >= limit, truth[tune]),
            "held_out": agreement(values[~tune] >= limit, truth[~tune]),
            "held_out_errors": [
                r["id"]
                for r, v, t in zip(rows, values, tune, strict=True)
                if not t and (v >= limit) != r["supported"]
            ],
        }
        print(checker, report["checkers"][checker])
    path = get_settings().reports_dir / "verifier.json"
    path.write_text(json.dumps(report, indent=1) + "\n", newline="\n")
    return report
