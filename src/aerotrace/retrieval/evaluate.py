"""Compare the search modes on the question set in evals/data/retrieval_questions.jsonl."""

import json
import re
import time
from datetime import UTC, datetime
from typing import Any, get_args

import numpy as np

from aerotrace.config import ROOT, get_settings
from aerotrace.db import session
from aerotrace.retrieval.search import Mode, Passage, search

QUESTIONS = ROOT / "evals" / "data" / "retrieval_questions.jsonl"


def load_questions() -> list[dict[str, Any]]:
    return [json.loads(line) for line in QUESTIONS.read_text(encoding="utf-8").splitlines()]


def is_relevant(passage: Passage, question: dict[str, Any]) -> bool:
    """Right document, right section, and the passage contains the fact that answers it."""
    heading = passage.section.split(" > ")[-1].lower()
    in_section = any(
        t["document"] == passage.document and t["section"].lower() in heading
        for t in question["targets"]
    )
    return in_section and re.search(question["must_match"], passage.text) is not None


def evaluate() -> dict[str, Any]:
    questions = load_questions()
    answerable = [q for q in questions if q["answerable"]]
    rows: dict[str, Any] = {}
    top_scores: dict[bool, list[float]] = {True: [], False: []}
    with session() as db:
        search(db, "warm up", 1)
        for mode in get_args(Mode):
            ranks: list[int | None] = []
            times = []
            for question in answerable:
                started = time.perf_counter()
                found = search(db, question["question"], 10, mode)
                times.append((time.perf_counter() - started) * 1000)
                ranks.append(
                    next((i for i, p in enumerate(found, 1) if is_relevant(p, question)), None)
                )
                if mode == "hybrid_rerank":
                    top_scores[True].append(found[0].score)
            reciprocal = np.array([1 / r if r else 0.0 for r in ranks])
            rng = np.random.default_rng(0)
            resampled = [rng.choice(reciprocal, len(reciprocal)).mean() for _ in range(2000)]
            rows[mode] = {
                **{
                    f"recall@{k}": round(float(np.mean([bool(r and r <= k) for r in ranks])), 4)
                    for k in (1, 3, 5, 10)
                },
                "mrr@10": round(float(reciprocal.mean()), 4),
                "mrr_ci95": [round(float(v), 4) for v in np.percentile(resampled, [2.5, 97.5])],
                "latency_ms_p50": round(float(np.percentile(times, 50)), 1),
                "missed_questions": [
                    q["id"] for q, r in zip(answerable, ranks, strict=True) if r is None or r > 5
                ],
            }
        for question in questions:
            if not question["answerable"]:
                found = search(db, question["question"], 1)
                top_scores[False].append(found[0].score)
    report = {
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "answerable_questions": len(answerable),
        "unanswerable_questions": len(questions) - len(answerable),
        "human_reviewed": sum(q["human_reviewed"] for q in questions),
        "relevance_rule": "correct document and section, and the passage contains the answering fact",
        "modes": rows,
        "top_reranker_score": {
            "answerable_median": round(float(np.median(top_scores[True])), 3),
            "answerable_min": round(min(top_scores[True]), 3),
            "unanswerable_median": round(float(np.median(top_scores[False])), 3),
            "unanswerable_max": round(max(top_scores[False]), 3),
        },
    }
    path = get_settings().reports_dir / "retrieval.json"
    path.write_text(json.dumps(report, indent=1) + "\n", newline="\n")
    for mode, row in rows.items():
        print(f"{mode:14}", {k: v for k, v in row.items() if k != "missed_questions"})
    print(report["top_reranker_score"])
    return report
