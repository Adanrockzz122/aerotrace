"""Turn a heatmap into a mask and measured regions.

All measurements are in pixels. Millimetres would need a known scale in the photo, which this
data does not have.
"""

import cv2
import numpy as np
from pydantic import BaseModel

from aerotrace.vision.types import BoolArray, FloatArray


class Region(BaseModel):
    id: int
    x: int
    y: int
    width: int
    height: int
    area_px: int
    area_percent: float
    length_px: float
    breadth_px: float
    centroid_x: float
    centroid_y: float
    peak_score: float


def make_mask(heatmap: FloatArray, threshold: float) -> BoolArray:
    return np.asarray(heatmap > threshold, dtype=np.bool_)


def find_regions(
    heatmap: FloatArray, mask: BoolArray, min_area_fraction: float = 0.0002, limit: int = 8
) -> list[Region]:
    """Connected areas of the mask, strongest first. Tiny specks are dropped."""
    height, width = mask.shape
    count, labels, stats, centroids = cv2.connectedComponentsWithStats(mask.astype(np.uint8))
    found: list[Region] = []
    for label in range(1, count):
        x, y, w, h, area = (int(v) for v in stats[label])
        if area < min_area_fraction * height * width:
            continue
        window = labels[y : y + h, x : x + w] == label
        rows, columns = np.nonzero(window)
        points = np.stack([columns, rows], axis=1).astype(np.float32)
        (_, _), (side_a, side_b), _ = cv2.minAreaRect(points)
        found.append(
            Region(
                id=0,
                x=x,
                y=y,
                width=w,
                height=h,
                area_px=area,
                area_percent=round(100 * area / (height * width), 3),
                length_px=round(float(max(side_a, side_b)) + 1, 1),
                breadth_px=round(float(min(side_a, side_b)) + 1, 1),
                centroid_x=round(float(centroids[label][0]), 1),
                centroid_y=round(float(centroids[label][1]), 1),
                peak_score=round(float(heatmap[y : y + h, x : x + w][window].max()), 4),
            )
        )
    found.sort(key=lambda r: r.peak_score, reverse=True)
    return [r.model_copy(update={"id": i}) for i, r in enumerate(found[:limit], start=1)]
