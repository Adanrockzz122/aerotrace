"""Decide whether a photo is good enough to inspect, before looking for defects.

Limits are learned from defect-free reference photos of the same part, not typed in by hand.
"""

import cv2
import numpy as np
from pydantic import BaseModel

from aerotrace.vision.types import ByteArray, FloatArray

MIN_SIDE = 256
MAX_SIDE = 8000
MAX_ASPECT = 2.0
ANALYSIS_SIZE = 512


class QualityLimits(BaseModel):
    """Learned per part category."""

    min_sharpness: float
    min_brightness: float
    max_brightness: float
    min_contrast: float
    max_clipped: float
    max_subject_distance: float


class QualityReport(BaseModel):
    usable: bool
    problems: list[str]
    measurements: dict[str, float]


def measure(image: ByteArray) -> dict[str, float]:
    grey = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
    small = cv2.resize(grey, (ANALYSIS_SIZE, ANALYSIS_SIZE), interpolation=cv2.INTER_AREA)
    contrast = float(small.std())
    # Edge energy divided by contrast, so a darker photo is not mistaken for a blurred one.
    edges = cv2.Laplacian(small.astype(np.float32), cv2.CV_32F)
    return {
        "sharpness": float(edges.std()) / max(contrast, 1.0),
        "brightness": float(small.mean()),
        "contrast": contrast,
        "clipped": float(((small <= 2) | (small >= 253)).mean()),
    }


def statistics(measurements: dict[str, float]) -> list[float]:
    """The same measurements in a fixed order, for the drift test."""
    return [measurements[k] for k in ("sharpness", "brightness", "contrast", "clipped")]


def subject_distance(cls: FloatArray, reference: FloatArray, neighbours: int = 3) -> float:
    """How far the whole image is from the closest reference photos (cosine distance)."""
    similarity = np.sort(reference @ cls)[-neighbours:]
    return float(1.0 - similarity.mean())


def learn_limits(measurements: list[dict[str, float]], distances: list[float]) -> QualityLimits:
    """Set limits a margin outside what the reference photos show."""

    def column(name: str) -> FloatArray:
        return np.array([m[name] for m in measurements])

    brightness = column("brightness")
    return QualityLimits(
        min_sharpness=float(column("sharpness").min() * 0.7),
        min_brightness=float(brightness.min() * 0.6),
        max_brightness=float(brightness.max() + 0.5 * (255 - brightness.max())),
        min_contrast=float(column("contrast").min() * 0.5),
        max_clipped=min(0.95, float(column("clipped").max()) + 0.15),
        max_subject_distance=float(np.array(distances).max()) * 1.6,
    )


def check_format(image: ByteArray) -> list[str]:
    height, width = image.shape[:2]
    if min(height, width) < MIN_SIDE:
        return [f"Resolution too low: {width} x {height}. The shorter side needs {MIN_SIDE} px."]
    if max(height, width) > MAX_SIDE:
        return [f"Image too large: {width} x {height}. The longer side may be {MAX_SIDE} px."]
    if max(height, width) / min(height, width) > MAX_ASPECT:
        return ["Unusual shape: the image should be close to square, like the reference photos."]
    return []


def assess(image: ByteArray, distance: float | None, limits: QualityLimits) -> QualityReport:
    values = measure(image)
    problems = check_format(image)
    if values["sharpness"] < limits.min_sharpness:
        problems.append("Too blurred: edges are much softer than in the reference photos.")
    if values["brightness"] < limits.min_brightness:
        problems.append("Too dark.")
    if values["brightness"] > limits.max_brightness or values["clipped"] > limits.max_clipped:
        problems.append("Overexposed or clipped: detail is lost in pure black or white areas.")
    if values["contrast"] < limits.min_contrast:
        problems.append("Contrast too low to see surface detail.")
    if distance is not None:
        values["subject_distance"] = distance
        if distance > limits.max_subject_distance:
            problems.append("This does not look like the selected part.")
    return QualityReport(
        usable=not problems,
        problems=problems,
        measurements={k: round(v, 4) for k, v in values.items()},
    )
