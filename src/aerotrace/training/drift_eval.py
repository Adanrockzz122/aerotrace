"""Show that the drift alarm fires when it should and stays quiet when it should not."""

from typing import Any

import cv2
import numpy as np

from aerotrace.config import get_settings
from aerotrace.training.build import write_report
from aerotrace.training.splits import load_manifest
from aerotrace.uncertainty.drift import detect_photo_drift
from aerotrace.vision import quality
from aerotrace.vision.detector import Detector
from aerotrace.vision.preprocess import load_rgb
from aerotrace.vision.types import CATEGORIES, ByteArray

WINDOW = 20
TRIALS = 20


def blur(sigma: float):  # type: ignore[no-untyped-def]
    return lambda image: cv2.GaussianBlur(image, (0, 0), sigma)


def light(gain: float):  # type: ignore[no-untyped-def]
    return lambda image: np.clip(image.astype(np.float32) * gain, 0, 255).astype(np.uint8)


CHANGES = {
    "none (new good images)": lambda image: image,
    "slight blur (sigma 1)": blur(1.0),
    "blur (sigma 3)": blur(3.0),
    "10% darker": light(0.9),
    "40% darker": light(0.6),
    "30% brighter": light(1.3),
}


def run() -> dict[str, Any]:
    detector = Detector(get_settings().models_dir)
    rng = np.random.default_rng(0)
    report: dict[str, Any] = {
        "window": WINDOW,
        "trials": TRIALS,
        "alpha": 0.01,
        "method": "Each trial draws a random window of images and tests it against the calibration set.",
        "categories": {},
    }
    cashew = sorted((get_settings().data_dir / "raw" / "visa" / "cashew").glob("*.JPG"))[:40]
    for category in CATEGORIES:
        model = detector.categories[category]

        def embed(images: list[ByteArray], size: int = model.config.size) -> np.ndarray:
            return np.stack([detector.backbone.features(i, size).whole for i in images])

        # Good photos that are neither calibration nor final test: validation plus some fit images.
        items = load_manifest(category, "val", "fit")
        fresh = [load_rgb(i.file) for i in items if i.defect_type == "good"]
        fresh = [fresh[i] for i in rng.permutation(len(fresh))[:40]]
        other = next(c for c in CATEGORIES if c != category)
        others = [load_rgb(i.file) for i in load_manifest(other, "fit")[:40]]
        sources = {name: [change(i) for i in fresh] for name, change in CHANGES.items()}
        sources["other part (" + other.replace("_", " ") + ")"] = others
        sources["unrelated domain (VisA cashew)"] = [load_rgb(p) for p in cashew]
        rows = {}
        for name, images in sources.items():
            vectors = embed(images)
            statistics = np.array([quality.statistics(quality.measure(i)) for i in images])
            results = []
            for trial in range(TRIALS):
                chosen = rng.choice(len(vectors), WINDOW, replace=False)
                reference = (model.calibration_embeddings, model.calibration_statistics)
                window = (vectors[chosen], statistics[chosen])
                results.append(detect_photo_drift(reference, window, seed=trial))
            rows[name] = {
                "alarm_rate": round(float(np.mean([r.drifted for r in results])), 3),
                "content_alarm_rate": round(
                    float(np.mean([r.content.drifted for r in results])), 3
                ),
                "capture_alarm_rate": round(
                    float(np.mean([r.capture.drifted for r in results])), 3
                ),
            }
            print(category, name, rows[name])
        report["categories"][category] = rows
    write_report("drift.json", report)
    return report
