"""Suggest a defect type from a handful of labelled examples, or say "unknown".

Each known type is represented by the average embedding of its examples (a prototype). A new
finding gets the type of the closest prototype, unless nothing is close enough.
"""

import numpy as np
from pydantic import BaseModel

from aerotrace.vision.patchcore import l2_normalise
from aerotrace.vision.types import FloatArray

UNKNOWN = "unknown"


class TypeSuggestion(BaseModel):
    label: str  # best known type, or "unknown"
    similarity: float
    runner_up: str | None
    margin: float


def region_embedding(patches: FloatArray, patch_map: FloatArray, share: float = 0.01) -> FloatArray:
    """Average the most anomalous patches, weighted by how anomalous they are."""
    weights = patch_map.ravel()
    count = max(3, round(share * len(weights)))
    index = np.argpartition(weights, -count)[-count:]
    w = weights[index] - weights.min()
    return l2_normalise((patches[index] * w[:, None]).sum(axis=0) / max(float(w.sum()), 1e-9))


def make_prototypes(
    embeddings: FloatArray, labels: list[str]
) -> tuple[FloatArray, list[str], FloatArray]:
    """Return prototypes, their names, and the common centre removed from every embedding."""
    centre = embeddings.mean(axis=0)
    centred = l2_normalise(embeddings - centre)
    names = sorted(set(labels))
    array = np.array(labels)
    prototypes = np.stack([centred[array == name].mean(axis=0) for name in names])
    return l2_normalise(prototypes), names, centre


def classify(
    embedding: FloatArray,
    prototypes: FloatArray,
    names: list[str],
    centre: FloatArray,
    min_similarity: float,
) -> TypeSuggestion:
    similarity = prototypes @ l2_normalise(embedding - centre)
    order = np.argsort(similarity)[::-1]
    best, second = int(order[0]), int(order[1])
    value = float(similarity[best])
    return TypeSuggestion(
        label=names[best] if value >= min_similarity else UNKNOWN,
        similarity=round(value, 4),
        runner_up=names[second if value >= min_similarity else best],
        margin=round(value - float(similarity[second]), 4),
    )
