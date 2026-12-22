"""Check the image quality gate: does it reject bad photos and leave usable ones alone?"""

from typing import Any

import numpy as np

from aerotrace.config import get_settings
from aerotrace.training.build import write_report
from aerotrace.training.drift_eval import blur, light
from aerotrace.training.splits import load_manifest
from aerotrace.uncertainty.routing import Route
from aerotrace.vision.detector import Detector
from aerotrace.vision.preprocess import load_rgb
from aerotrace.vision.types import CATEGORIES


def run() -> dict[str, Any]:
    detector = Detector(get_settings().models_dir)
    cashew = sorted((get_settings().data_dir / "raw" / "visa" / "cashew").glob("*.JPG"))[40:60]
    report: dict[str, Any] = {"split": "val", "rejected": {}}
    for category in CATEGORIES:
        items = load_manifest(category, "val")
        images = [load_rgb(i.file) for i in items]
        other = next(c for c in CATEGORIES if c != category)
        groups = {
            "unchanged, good": [
                i for i, m in zip(images, items, strict=True) if m.defect_type == "good"
            ],
            "unchanged, defective": [
                i for i, m in zip(images, items, strict=True) if m.defect_type != "good"
            ],
            "heavy blur (sigma 6)": [blur(6.0)(i) for i in images],
            "very dark (15% light)": [light(0.15)(i) for i in images],
            "overexposed (3x light)": [light(3.0)(i) for i in images],
            "too small (128 px)": [i[::8, ::8] for i in images],
            "other part": [load_rgb(i.file) for i in load_manifest(other, "val")],
            "unrelated object (VisA cashew)": [load_rgb(p) for p in cashew],
        }
        rows = {}
        for name, group in groups.items():
            routes = [
                detector.inspect(np.ascontiguousarray(i), category).finding.route for i in group
            ]
            rejected = sum(r is Route.UNUSABLE_IMAGE for r in routes)
            rows[name] = f"{rejected}/{len(group)}"
            print(category, name, rows[name])
        report["rejected"][category] = rows
    write_report("quality_gate.json", report)
    return report
