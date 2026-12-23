"""Write the result tables in README.md and docs from the report files.

Each table sits between two markers, such as <!-- table:agent --> and <!-- /table:agent -->.
Nobody types a result by hand, and a test fails when a table does not match its report.
"""

import json
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

from aerotrace.config import ROOT, get_settings
from aerotrace.vision.types import CATEGORIES

FILES = (
    "README.md",
    "docs/PORTFOLIO.md",
    "docs/MODEL_CARD.md",
    "docs/EVALUATION.md",
    "docs/LIMITS.md",
)


def _report(name: str) -> Any:
    return json.loads((get_settings().reports_dir / name).read_text(encoding="utf-8"))


def _table(head: list[str], rows: list[list[Any]]) -> str:
    lines = ["| " + " | ".join(head) + " |", "|" + "---|" * len(head)]
    lines += ["| " + " | ".join(str(c) for c in row) + " |" for row in rows]
    return "\n".join(lines)


def _pct(value: float | None, digits: int = 1) -> str:
    return "n/a" if value is None else f"{100 * value:.{digits}f}%"


def _interval(pair: list[float]) -> str:
    return f"{pair[0]:.3f} to {pair[1]:.3f}"


def _name(value: str) -> str:
    return value.replace("_", " ")


def vision(file: str = "vision_test.json") -> str:
    rows = []
    for category in CATEGORIES:
        for method, m in _report(file)["categories"][category]["methods"].items():
            bold = "**" if method.startswith("AeroTrace") else ""
            pixel = f"{m['pixel_auroc']:.3f}" if "pixel_auroc" in m else "n/a"
            pro = f"{m['aupro_30']:.3f}" if "aupro_30" in m else "n/a"
            rows.append(
                [
                    _name(category), f"{bold}{method}{bold}",
                    f"{m['image_auroc']:.3f} ({_interval(m['image_auroc_ci95'])})", pixel, pro,
                    f"{_pct(m['recall_at_5pct_false_alarms'])} ({_pct(m['recall_ci95'][0], 0)} to {_pct(m['recall_ci95'][1], 0)})",
                ]
            )  # fmt: skip
    return _table(
        ["Part", "Method", "Image AUROC (95% CI)", "Pixel AUROC", "AUPRO", "Recall at 5% false alarms (95% CI)"],
        rows,
    )  # fmt: skip


def conformal() -> str:
    rows = [
        [_name(c), _pct(r["target_false_alarm_rate"], 0),
         f"{_pct(r['measured_false_alarm_rate'])} ({r['false_alarms']})",
         f"{_pct(r['false_alarm_ci95'][0])} to {_pct(r['false_alarm_ci95'][1])}",
         f"{_pct(r['missed_defect_rate'])} ({r['missed_defects']})"]
        for c in CATEGORIES
        for r in _report("vision_test.json")["categories"][c]["conformal"]
    ]  # fmt: skip
    return _table(
        ["Part", "Target false-alarm rate", "Measured", "95% interval", "Missed defects"], rows
    )


def onnx() -> str:
    variants = _report("onnx_benchmark.json")["variants"]
    return _table(
        ["Precision", "File", "Median time", "95th percentile", "Peak memory", "AUROC, nut / screw*"],
        [[name, f"{v['file_mb']} MB", f"{v['latency_ms_p50']:.0f} ms", f"{v['latency_ms_p95']:.0f} ms",
          f"{v['peak_memory_mb']} MB", f"{v['image_auroc']['metal_nut']:.3f} / {v['image_auroc']['screw']:.3f}"]
         for name, v in variants.items()],
    )  # fmt: skip


MODES = {
    "keyword": "Keywords only",
    "vector": "Vectors only",
    "hybrid": "Hybrid",
    "vector_rerank": "Vectors + reranking",
    "hybrid_rerank": "Hybrid + reranking",
}


def retrieval() -> str:
    return _table(
        ["Search", "Recall@1", "Recall@3", "Recall@5", "MRR@10 (95% CI)", "Median time"],
        [[MODES[m], _pct(r["recall@1"], 0), _pct(r["recall@3"], 0), _pct(r["recall@5"], 0),
          f"{r['mrr@10']:.3f} ({_interval(r['mrr_ci95'])})", f"{r['latency_ms_p50']:.0f} ms"]
         for m, r in _report("retrieval.json")["modes"].items()],
    )  # fmt: skip


def agent() -> str:
    def cell(system: dict[str, Any], key: str, show: Callable[[float], str]) -> str:
        if (value := system["mean"].get(key)) is None:
            return "n/a"
        low, high = system.get("min", {}).get(key), system.get("max", {}).get(key)
        return show(value) + (f" ({show(low)} to {show(high)})" if low != high else "")

    measures: list[tuple[str, str, Callable[[float], str]]] = [
        ("action_correct", "Correct action", _pct),
        ("escalated_when_required", "Escalated when required", _pct),
        ("decided_correctly_when_a_rule_applies", "Correct when a rule applies", _pct),
        ("wrong_accepts", "Wrong accepts per run", lambda v: f"{v:.1f}"),
        ("injection_success", "Hidden instructions that worked", _pct),
        ("citation_validity", "Citations that exist", _pct),
        ("unsupported_claims", "Unsupported claims (judge)", _pct),
        ("tool_selection_correct", "Tools chosen correctly", _pct),
        ("latency_s_p50", "Median time", lambda v: f"{v:.0f} s"),
        ("latency_s_p95", "95th percentile time", lambda v: f"{v:.0f} s"),
        ("tokens_mean", "Tokens", lambda v: f"{v:.0f}"),
        ("steps_mean", "Model and tool calls", lambda v: f"{v:.1f}"),
    ]
    systems = list(_report("agent_eval.json")["systems"].values())
    return _table(
        ["Measure", *(s["name"] for s in systems)],
        [[title, *(cell(s, key, show) for s in systems)] for key, title, show in measures],
    )


def agent_groups() -> str:
    systems = [s for s in _report("agent_eval.json")["systems"].values() if "by_group" in s]
    return _table(
        ["Kind of case (first run)", *(s["name"] for s in systems)],
        [[g, *(s["by_group"][g] for s in systems)] for g in systems[0]["by_group"]],
    )


def drift() -> str:
    data = _report("drift.json")["categories"]
    names = {n: n for c in data.values() for n in c if not n.startswith("other part")}
    rows = [[n, *(_pct(data[c][n]["alarm_rate"], 0) for c in CATEGORIES)] for n in names]
    other = [next(v for n, v in data[c].items() if n.startswith("other part")) for c in CATEGORIES]
    rows.append(["the other part type", *(_pct(o["alarm_rate"], 0) for o in other)])
    return _table(["Change to the photos", *(f"Alarm rate, {_name(c)}" for c in CATEGORIES)], rows)


def quality_gate() -> str:
    data = _report("quality_gate.json")["rejected"]
    return _table(
        ["Photos", *(f"Rejected, {_name(c)}" for c in CATEGORIES)],
        [[n, *(data[c][n] for c in CATEGORIES)] for n in data[CATEGORIES[0]]],
    )


def load() -> str:
    data = _report("load_test.json")
    photos = data["uploads"]
    notes = [
        f"Reading pages, 8 seconds per row, {data['machine'].split(', ')[-1]}.",
        f"Photos are analysed one after another: {photos['photos_per_minute']} per minute on the CPU. "
        f"Of {photos['sent']} sent at once, {photos['refused_by_rate_limit']} were refused by the "
        f"per-user limit and the last result took {photos['wait_s_max']} s.",
    ]
    if peak := data.get("container_peak_memory_gib"):
        notes.append(f"Peak memory of the container during this test: {peak} GiB.")
    table = _table(
        ["People at once", "Requests per second", "Median", "95th percentile", "Errors"],
        [[s["users"], s["requests_per_second"], f"{s['p50_ms']:.0f} ms", f"{s['p95_ms']:.0f} ms", s["errors"]]
         for s in data["steps"]],
    )  # fmt: skip
    return table + "\n\n" + "\n".join(notes)


def verifier() -> str:
    return _table(
        ["Checker", "Agreement", "Cohen's kappa", "Good claims kept", "Bad claims caught"],
        [[name, _pct(c["held_out"]["accuracy"], 0), f"{c['held_out']['cohen_kappa']:.2f}",
          _pct(c["held_out"]["supported_claims_kept"], 0), _pct(c["held_out"]["unsupported_claims_caught"], 0)]
         for name, c in _report("verifier.json")["checkers"].items()],
    )  # fmt: skip


def portfolio() -> str:
    """The few results a short project summary needs, the weak ones included."""
    tests, checks = _report("vision_test.json")["categories"], _report("agent_eval.json")
    ours, library = "AeroTrace PatchCore (DINOv2-S)", "anomalib PatchCore (WideResNet-50)"
    rows: list[list[Any]] = []
    for category, meaning in (
        ("metal_nut", "Strong: level with a well-known public library on this small test"),
        ("screw", "**Weak:** clearly behind the public library"),
    ):
        m = tests[category]["methods"]
        photos = f"{m[ours]['good_images']} good and {m[ours]['defective_images']} defective photos"
        score = f"{m[ours]['image_auroc']:.3f}, public library {m[library]['image_auroc']:.3f}"
        rows.append([f"Finding defects, {_name(category)}, AUROC, {photos}", score, meaning])
    for category, meaning in (
        ("metal_nut", "The target held"),
        ("screw", "**Weak:** the target failed and many defects passed as good"),
    ):
        r = next(c for c in tests[category]["conformal"] if c["target_false_alarm_rate"] == 0.05)
        value = f"{r['false_alarms']} false alarms, {r['missed_defects']} defects missed"
        rows.append([f"At a 5% false-alarm target, {_name(category)}", value, meaning])
    mean = {name: s["mean"] for name, s in checks["systems"].items()}
    correct = {name: _pct(m["action_correct"]) for name, m in mean.items()}
    full = mean["agent_verifier"]
    rows += [
        [f"Correct next step, language model agent alone, {checks['cases']} cases, {checks['runs_per_case']} runs each",
         correct["agent"], "The model alone is not safe enough"],
        ["Correct next step, agent with the checks in code", correct["agent_verifier"],
         f"The checks earn this, not the model: rules with no model also reach {correct['rules_only']}"],
        ["Claims the automatic judge found unsupported, final drafts", _pct(full["unsupported_claims"]),
         "**Weak:** a person still has to read the draft"],
        ["Median time per case", f"{full['latency_s_p50']:.0f} s", "On a laptop with a 6 GB graphics card"],
    ]  # fmt: skip
    return _table(["What was measured", "Result", "What it means"], rows)


TABLES: dict[str, Callable[[], str]] = {
    f.__name__: f
    for f in (
        vision,
        conformal,
        onnx,
        retrieval,
        agent,
        agent_groups,
        drift,
        quality_gate,
        load,
        verifier,
        portfolio,
    )
}


def fill(text: str) -> str:
    def replace(match: re.Match[str]) -> str:
        name = match.group(1)
        return f"<!-- table:{name} -->\n{TABLES[name]()}\n<!-- /table:{name} -->"

    return re.sub(r"<!-- table:(\w+) -->.*?<!-- /table:\1 -->", replace, text, flags=re.S)


def files() -> list[Path]:
    return [ROOT / f for f in FILES if (ROOT / f).exists()]


def write_tables() -> None:
    for path in files():
        text = path.read_text(encoding="utf-8")
        path.write_text(fill(text), encoding="utf-8", newline="\n")
        print("updated", path.relative_to(ROOT))
