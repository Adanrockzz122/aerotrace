"""PatchCore-style anomaly scoring, written from the paper (Roth et al., 2022).

The idea in one paragraph: cut every defect-free image into patches and remember what each patch
looks like as a vector. For a new image, find the closest remembered patch for each of its patches.
A patch far from everything remembered has never been seen on a good part, so it is suspicious.

Building the memory bank (coreset sampling) happens in `aerotrace.training`.
"""

from dataclasses import dataclass

import cv2
import numpy as np

from aerotrace.vision.types import FloatArray


@dataclass(frozen=True)
class PatchScores:
    image_score: float
    patch_map: FloatArray  # one distance per patch, grid x grid


def neighbourhood_average(patches: FloatArray, grid: int) -> FloatArray:
    """Blend each patch with its 3 x 3 neighbours so it carries a little local context."""
    dims = patches.shape[-1]
    image = patches.reshape(grid, grid, dims).astype(np.float32)
    # OpenCV handles at most 4 channels in some builds, so filter in slices.
    parts = [
        cv2.blur(image[:, :, i : i + 4], (3, 3), borderType=cv2.BORDER_REPLICATE).reshape(
            grid * grid, -1
        )
        for i in range(0, dims, 4)
    ]
    return np.concatenate(parts, axis=1)


def l2_normalise(vectors: FloatArray) -> FloatArray:
    norms = np.linalg.norm(vectors, axis=-1, keepdims=True)
    return np.asarray(vectors / np.maximum(norms, 1e-12), dtype=np.float32)


def nearest_distances(queries: FloatArray, bank: FloatArray, block: int = 1024) -> FloatArray:
    """Euclidean distance from each unit-length query to its nearest unit-length bank vector."""
    best = np.empty(len(queries), dtype=np.float32)
    for start in range(0, len(queries), block):
        similarity = queries[start : start + block] @ bank.T
        best[start : start + block] = similarity.max(axis=1)
    # For unit vectors: distance^2 = 2 - 2 * cosine similarity.
    return np.sqrt(np.maximum(2.0 - 2.0 * best, 0.0))


def score_patches(
    patches: FloatArray, bank: FloatArray, grid: int, top_fraction: float
) -> PatchScores:
    """Score one image. `patches` must be prepared the same way as the bank.

    The image score is the mean of the highest patch distances. With `top_fraction` at 0 it is
    just the maximum, as in the original paper.
    """
    distances = nearest_distances(patches, bank)
    count = max(1, round(top_fraction * len(distances)))
    top = np.partition(distances, -count)[-count:]
    return PatchScores(float(top.mean()), distances.reshape(grid, grid))


def upsample(patch_map: FloatArray, height: int, width: int, sigma: float = 4.0) -> FloatArray:
    """Turn the coarse patch grid into a smooth heatmap at image resolution."""
    large = cv2.resize(
        patch_map.astype(np.float32), (width, height), interpolation=cv2.INTER_LINEAR
    )
    return np.asarray(cv2.GaussianBlur(large, (0, 0), sigma), dtype=np.float32)
