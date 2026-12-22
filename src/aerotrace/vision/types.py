"""Shared constants and small data types for the vision pipeline."""

from typing import Any

import numpy as np
from numpy.typing import NDArray

FloatArray = NDArray[np.floating[Any]]
IntArray = NDArray[np.signedinteger[Any]]
ByteArray = NDArray[np.uint8]
BoolArray = NDArray[np.bool_]

CATEGORIES = ("metal_nut", "screw")
PATCH = 14  # DINOv2 looks at the image in 14 x 14 pixel patches
