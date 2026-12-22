"""Vision and uncertainty results.

`evaluate("val")` can be run freely. `evaluate("test")` records the model version in a ledger and
refuses to score a different model later, so the final test set cannot quietly become a tuning set.
"""

import json
import time
from datetime import UTC, datetime
from typing import Any

import cv2
import numpy as np

from aerotrace.config import ROOT, get_settings
from aerotrace.training.build import write_report
from aerotrace.training.splits import Item, load_manifest
from aerotrace.training.tune import load_masks
from aerotrace.uncertainty.conformal import p_value, smallest_alpha
from aerotrace.uncertainty.routing import Route
from aerotrace.vision.detector import Detector, Result
from aerotrace.vision.metrics import (
    aupro,
    auroc,
    bootstrap_ci,
    pixel_auroc,
    recall_at_false_alarm_rate,
    wilson_interval,
)
from aerotrace.vision.patchcore import nearest_distances, score_patches, upsample
from aerotrace.vision.preprocess import load_rgb, to_model_input
from aerotrace.vision.types import CATEGORIES, PATCH, BoolArray, FloatArray

LEDGER = ROOT / "reports" / "test_ledger.json"
ALPHAS = (0.02, 0.05, 0.10, 0.15, 0.20)
MAP_SIZE = 512


def check_ledger(version: str) -> None:
    ledger = json.loads(LEDGER.read_text()) if LEDGER.exists() else []
    used = {entry["model_version"] for entry in ledger}
    if used and version not in used:
        raise SystemExit(
            f"The final test split was already used for model {sorted(used)}. "
            f"Scoring model {version} would turn it into a tuning set."
        )
    ledger.append({"model_version": version, "at": datetime.now(UTC).isoformat(timespec="seconds")})
    LEDGER.write_text(json.dumps(ledger, indent=1) + "\n")


def detection_metrics(
    scores: FloatArray, is_bad: BoolArray, maps: list[FloatArray] | None, masks: list[BoolArray]
) -> dict[str, Any]:
    good, bad = scores[~is_bad], scores[is_bad]
    low, high = bootstrap_ci(auroc, good, bad)
    r_low, r_high = bootstrap_ci(
        lambda g, b: recall_at_false_alarm_rate(g, b, 0.05), good, bad, rounds=1000
    )
    row: dict[str, Any] = {
        "good_images": len(good),
        "defective_images": len(bad),
        "image_auroc": round(auroc(good, bad), 4),
        "image_auroc_ci95": [round(low, 4), round(high, 4)],
        "recall_at_5pct_false_alarms": round(recall_at_false_alarm_rate(good, bad, 0.05), 4),
        "recall_ci95": [round(r_low, 4), round(r_high, 4)],
    }
    if maps is not None:
        row["pixel_auroc"] = round(pixel_auroc(maps, masks), 4)
        row["aupro_30"] = round(aupro(maps, masks), 4)
    return row


class MeanImageBaseline:
    """The simplest thing that could work: compare each pixel with the average good photo."""

    def __init__(self, fit: list[Item]) -> None:
        stack = np.stack([self._prepare(i) for i in fit])
        self.mean, self.std = stack.mean(0), stack.std(0) + 5.0

    @staticmethod
    def _prepare(item: Item) -> FloatArray:
        grey = cv2.cvtColor(load_rgb(item.file), cv2.COLOR_RGB2GRAY)
        small = cv2.resize(grey, (256, 256), interpolation=cv2.INTER_AREA).astype(np.float32)
        return np.asarray(cv2.GaussianBlur(small, (0, 0), 2.0))

    def map(self, item: Item) -> FloatArray:
        return np.asarray(np.abs(self._prepare(item) - self.mean) / self.std)


def conformal_table(
    calibration: FloatArray, scores: FloatArray, is_bad: BoolArray, origins: list[str]
) -> list[dict[str, Any]]:
    p = np.array([p_value(s, calibration) for s in scores])
    rows = []
    from_train = np.array([o == "train" for o in origins])
    for alpha in ALPHAS:
        flagged = p <= alpha
        alarms, goods = int(flagged[~is_bad].sum()), int((~is_bad).sum())
        missed, bads = int((~flagged[is_bad]).sum()), int(is_bad.sum())
        rows.append(
            {
                "target_false_alarm_rate": alpha,
                "measured_false_alarm_rate": round(alarms / goods, 4),
                "false_alarm_ci95": [round(v, 4) for v in wilson_interval(alarms, goods)],
                "false_alarms": f"{alarms}/{goods}",
                "false_alarms_held_back_good": f"{int(flagged[~is_bad & from_train].sum())}/{int((~is_bad & from_train).sum())}",
                "false_alarms_official_test_good": f"{int(flagged[~is_bad & ~from_train].sum())}/{int((~is_bad & ~from_train).sum())}",
                "missed_defect_rate": round(missed / bads, 4),
                "missed_ci95": [round(v, 4) for v in wilson_interval(missed, bads)],
                "missed_defects": f"{missed}/{bads}",
            }
        )
    return rows


def risk_coverage(p: FloatArray, is_bad: BoolArray) -> list[dict[str, float]]:
    """Pass the most normal-looking parts automatically and send the rest to a person.

    Coverage is the share handled automatically. Risk is the share of those that are defective.
    """
    order = np.argsort(-p, kind="stable")
    errors = np.cumsum(is_bad[order])
    handled = np.arange(1, len(p) + 1)
    return [
        {"coverage": round(float(n / len(p)), 4), "risk": round(float(e / n), 4)}
        for n, e in zip(handled, errors, strict=True)
    ]


def type_metrics(
    items: list[Item], results: list[Result], detector: Detector, category: str
) -> dict[str, Any]:
    names = detector.categories[category].config.type_names
    confusion: dict[str, dict[str, int]] = {n: {} for n in names}
    for item, result in zip(items, results, strict=True):
        suggestion = result.finding.defect_type
        if item.defect_type != "good" and suggestion:
            row = confusion[item.defect_type]
            row[suggestion.label] = row.get(suggestion.label, 0) + 1
    total = sum(sum(r.values()) for r in confusion.values())
    right = sum(confusion[n].get(n, 0) for n in names)
    unknown = sum(r.get("unknown", 0) for r in confusion.values())
    return {
        "flagged_defects": total,
        "correct": round(right / total, 4),
        "correct_ci95": [round(v, 4) for v in wilson_interval(right, total)],
        "said_unknown": round(unknown / total, 4),
        "wrong": round((total - right - unknown) / total, 4),
        "chance_level": round(1 / len(names), 4),
        "confusion": confusion,
    }


def anomalib_scores(category: str, split: str) -> dict[str, FloatArray] | None:
    path = get_settings().data_dir / "benchmarks" / f"anomalib_{category}_{split}.npz"
    if not path.exists():
        return None
    with np.load(path) as stored:
        return {k: stored[k] for k in stored.files}


def evaluate(split: str) -> dict[str, Any]:
    detector = Detector(get_settings().models_dir)
    if split == "test":
        check_ledger(detector.version)
    report: dict[str, Any] = {
        "split": split,
        "model_version": detector.version,
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "categories": {},
    }
    for category in CATEGORIES:
        items = load_manifest(category, split)
        is_bad = np.array([i.defect_type != "good" for i in items])
        model = detector.categories[category]
        size, grid = model.config.size, model.config.size // PATCH
        masks = load_masks(items, MAP_SIZE)

        started = time.time()
        results = [detector.inspect(load_rgb(i.file), category) for i in items]
        # Detection metrics cover every image, including any the quality gate turned away.
        scores, maps, whole = [], [], []
        from aerotrace.vision.backbone import prepare

        for item in items:
            raw = detector.backbone(to_model_input(load_rgb(item.file), size)[None])
            patches, cls = prepare(raw[0][0], raw[1][0], size)
            scored = score_patches(patches, model.bank, grid, model.config.top_fraction)
            scores.append(scored.image_score)
            maps.append(upsample(scored.patch_map, MAP_SIZE, MAP_SIZE, sigma=3.0))
            whole.append(float(nearest_distances(cls[None], model.reference)[0]))
        score_array = np.array(scores)

        baseline = MeanImageBaseline(load_manifest(category, "fit"))
        base_maps = [baseline.map(i) for i in items]
        base_scores = np.array([float(np.quantile(m, 0.999)) for m in base_maps])
        base_large = [cv2.resize(m, (MAP_SIZE, MAP_SIZE)) for m in base_maps]
        methods = {
            "mean image difference": detection_metrics(base_scores, is_bad, base_large, masks),
            "whole-image nearest neighbour": detection_metrics(
                np.array(whole), is_bad, None, masks
            ),
            "AeroTrace PatchCore (DINOv2-S)": detection_metrics(score_array, is_bad, maps, masks),
        }
        if (reference := anomalib_scores(category, split)) is not None:
            order = {p: i for i, p in enumerate(reference["paths"])}
            index = [order[i.path] for i in items]
            methods["anomalib PatchCore (WideResNet-50)"] = detection_metrics(
                reference["scores"][index], is_bad, list(reference["maps"][index]), masks
            )

        kinds = sorted({i.defect_type for i in items} - {"good"})
        routes = [r.finding.route for r in results]
        p = np.array([p_value(s, model.calibration_scores) for s in scores])
        unusable = np.array([r is Route.UNUSABLE_IMAGE for r in routes])
        report["categories"][category] = {
            "methods": methods,
            "image_auroc_by_defect": {
                k: round(
                    auroc(
                        score_array[~is_bad],
                        score_array[np.array([i.defect_type == k for i in items])],
                    ),
                    4,
                )
                for k in kinds
            },
            "conformal": conformal_table(
                model.calibration_scores, score_array, is_bad, [i.origin for i in items]
            ),
            "calibration_images": len(model.calibration_scores),
            "smallest_supported_alpha": round(smallest_alpha(len(model.calibration_scores)), 4),
            "risk_coverage": risk_coverage(p, is_bad),
            "routes": {
                "good": {
                    r: int(sum(x == r for x, b in zip(routes, is_bad, strict=True) if not b))
                    for r in Route
                },
                "defective": {
                    r: int(sum(x == r for x, b in zip(routes, is_bad, strict=True) if b))
                    for r in Route
                },
            },
            "rejected_as_unusable": f"{int(unusable.sum())}/{len(items)}",
            "defect_type": type_metrics(items, results, detector, category),
            "missed": [
                {"path": i.path, "defect": i.defect_type, "p_value": round(float(v), 4)}
                for i, v, b in zip(items, p, is_bad, strict=True)
                if b and v > model.config.alpha
            ],
        }
        print(f"{category}: {time.time() - started:.0f}s")
        for name, row in methods.items():
            print(f"  {name:38} {row}")
    write_report(f"vision_{split}.json", report)
    return report
