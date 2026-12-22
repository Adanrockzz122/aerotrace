"""Notice when new photos stop looking like the photos the system was calibrated on.

Uses the maximum mean discrepancy (MMD) between two sets of whole-image embeddings: roughly,
"are these two groups drawn from the same crowd?". A permutation test turns it into a p-value.

The embeddings notice a change of subject or heavy blur, but they are trained to ignore lighting. So
a second test compares plain photo statistics such as brightness and sharpness.
"""

import numpy as np
from pydantic import BaseModel

from aerotrace.vision.types import FloatArray, IntArray


class DriftResult(BaseModel):
    mmd2: float
    p_value: float
    window: int
    drifted: bool


class PhotoDrift(BaseModel):
    content: DriftResult  # what the photos show
    capture: DriftResult  # how they were taken
    drifted: bool


def _kernel(points: FloatArray) -> FloatArray:
    squared = np.maximum(
        (points**2).sum(1)[:, None] + (points**2).sum(1)[None] - 2 * points @ points.T, 0
    )
    bandwidth = np.median(squared[squared > 1e-12])  # the usual median heuristic
    return np.asarray(np.exp(-squared / bandwidth))


def _mmd2(kernel: FloatArray, first: IntArray, second: IntArray) -> float:
    n, m = len(first), len(second)
    a = kernel[np.ix_(first, first)]
    b = kernel[np.ix_(second, second)]
    return float(
        (a.sum() - np.trace(a)) / (n * (n - 1))
        + (b.sum() - np.trace(b)) / (m * (m - 1))
        - 2 * kernel[np.ix_(first, second)].mean()
    )


def detect_drift(
    reference: FloatArray, window: FloatArray, alpha: float = 0.01, rounds: int = 500, seed: int = 0
) -> DriftResult:
    points = np.concatenate([reference, window]).astype(np.float64)
    kernel = _kernel(points)
    n = len(reference)
    index = np.arange(len(points))
    observed = _mmd2(kernel, index[:n], index[n:])
    rng = np.random.default_rng(seed)
    as_large = 0
    for _ in range(rounds):
        shuffled = rng.permutation(index)
        as_large += _mmd2(kernel, shuffled[:n], shuffled[n:]) >= observed
    p = (1 + as_large) / (rounds + 1)
    return DriftResult(
        mmd2=round(observed, 6), p_value=round(p, 5), window=len(window), drifted=p <= alpha
    )


def detect_photo_drift(
    reference: tuple[FloatArray, FloatArray],
    window: tuple[FloatArray, FloatArray],
    alpha: float = 0.01,
    seed: int = 0,
) -> PhotoDrift:
    """Test (embeddings, photo statistics). Each test gets half of the false-alarm budget."""
    centre, spread = reference[1].mean(axis=0), reference[1].std(axis=0) + 1e-6
    content = detect_drift(reference[0], window[0], alpha / 2, seed=seed)
    capture = detect_drift(
        (reference[1] - centre) / spread, (window[1] - centre) / spread, alpha / 2, seed=seed
    )
    return PhotoDrift(content=content, capture=capture, drifted=content.drifted or capture.drifted)
