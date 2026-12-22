"""Split conformal prediction: turn an anomaly score into a false-alarm guarantee.

Keep some good parts aside (the calibration set). The p-value of a new part is the share of
those good parts that look at least as strange as it does. If we investigate whenever the p-value
is at or below alpha, then at most a fraction alpha of good parts is flagged, on average.

This holds only if new good parts come from the same process as the calibration parts
(exchangeability). It says nothing about how many defects are missed: that is always reported
separately. Drift monitoring exists because the first assumption can break.
"""

import math

import numpy as np

from aerotrace.vision.types import FloatArray


def p_value(score: float, calibration: FloatArray) -> float:
    return float((1 + np.sum(calibration >= score)) / (len(calibration) + 1))


def threshold(calibration: FloatArray, alpha: float) -> float:
    """Scores above this have a p-value of alpha or less. Infinite if alpha is too small."""
    n = len(calibration)
    rank = math.ceil((n + 1) * (1 - alpha))
    return math.inf if rank > n else float(np.sort(calibration)[rank - 1])


def smallest_alpha(n: int) -> float:
    """The strictest false-alarm rate that n calibration images can support."""
    return 1 / (n + 1)
