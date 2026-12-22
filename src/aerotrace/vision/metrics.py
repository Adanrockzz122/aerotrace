"""Detection metrics, written out so every number can be explained. Checked against scikit-learn."""

from collections.abc import Callable, Sequence

import cv2
import numpy as np

from aerotrace.vision.types import BoolArray, FloatArray


def auroc(good: FloatArray, bad: FloatArray) -> float:
    """Chance that a random defective item scores above a random good one (ties count half)."""
    ordered = np.sort(good)
    below = np.searchsorted(ordered, bad, side="left")
    not_above = np.searchsorted(ordered, bad, side="right")
    return float((below + not_above).sum() / (2.0 * len(good) * len(bad)))


def recall_at_false_alarm_rate(good: FloatArray, bad: FloatArray, rate: float) -> float:
    """Share of defects caught when at most `rate` of these good images raise an alarm."""
    allowed = int(np.floor(rate * len(good)))
    threshold = np.sort(good)[::-1][allowed]
    return float((bad > threshold).mean())


def aupro(heatmaps: Sequence[FloatArray], masks: Sequence[BoolArray], limit: float = 0.3) -> float:
    """Area under the per-region-overlap curve up to a pixel false-positive rate of `limit`.

    Every defect region counts equally, so large defects cannot hide missed small ones.
    """
    good_pixels = np.concatenate([h[~m].ravel() for h, m in zip(heatmaps, masks, strict=True)])
    regions: list[FloatArray] = []
    for heatmap, mask in zip(heatmaps, masks, strict=True):
        count, labels = cv2.connectedComponents(mask.astype(np.uint8), connectivity=8)
        regions += [np.sort(heatmap[labels == i]) for i in range(1, count)]
    rates = np.concatenate([[0.0], np.geomspace(1e-5, limit, 300)])
    good_pixels.sort()
    index = np.clip(((1 - rates) * len(good_pixels)).astype(int), 0, len(good_pixels) - 1)
    thresholds = good_pixels[index]
    overlap = np.mean(
        [1 - np.searchsorted(r, thresholds, "right") / len(r) for r in regions], axis=0
    )
    return float(np.trapezoid(overlap, rates) / limit)


def pixel_auroc(heatmaps: Sequence[FloatArray], masks: Sequence[BoolArray]) -> float:
    good = np.concatenate([h[~m] for h, m in zip(heatmaps, masks, strict=True)])
    bad = np.concatenate([h[m] for h, m in zip(heatmaps, masks, strict=True)])
    return auroc(good, bad)


def best_f1_threshold(heatmaps: Sequence[FloatArray], masks: Sequence[BoolArray]) -> float:
    """Pixel threshold with the best F1 score, from a 2000-bin histogram."""
    scores = np.concatenate([h.ravel() for h in heatmaps])
    truth = np.concatenate([m.ravel() for m in masks])
    edges = np.linspace(scores.min(), scores.max(), 2001)
    bad = np.histogram(scores[truth], edges)[0][::-1].cumsum()[::-1]
    everything = np.histogram(scores, edges)[0][::-1].cumsum()[::-1]
    f1 = 2 * bad / np.maximum(everything + truth.sum(), 1)
    return float(edges[int(np.argmax(f1))])


def bootstrap_ci(
    statistic: Callable[[FloatArray, FloatArray], float],
    good: FloatArray,
    bad: FloatArray,
    rounds: int = 2000,
    seed: int = 0,
) -> tuple[float, float]:
    """95% interval: resample the images with replacement and recompute the statistic."""
    rng = np.random.default_rng(seed)
    values = [
        statistic(rng.choice(good, len(good)), rng.choice(bad, len(bad))) for _ in range(rounds)
    ]
    low, high = np.percentile(values, [2.5, 97.5])
    return float(low), float(high)


def wilson_interval(successes: int, total: int) -> tuple[float, float]:
    """95% interval for a proportion. Behaves sensibly for small samples and for 0 or 100%."""
    if total == 0:
        return 0.0, 1.0
    z = 1.959964
    p = successes / total
    centre = (p + z**2 / (2 * total)) / (1 + z**2 / total)
    half = z * np.sqrt(p * (1 - p) / total + z**2 / (4 * total**2)) / (1 + z**2 / total)
    return float(max(0.0, centre - half)), float(min(1.0, centre + half))
