"""Image loading and resizing. Training and serving share this file, so they cannot drift apart."""

import io
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps

from aerotrace.vision.types import ByteArray, FloatArray

_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def load_rgb(source: Path | bytes) -> ByteArray:
    """Read an image, apply its EXIF rotation, and return height x width x 3 bytes."""
    with Image.open(io.BytesIO(source) if isinstance(source, bytes) else source) as image:
        return np.asarray(ImageOps.exif_transpose(image).convert("RGB"), dtype=np.uint8)


def to_model_input(image: ByteArray, size: int) -> FloatArray:
    """Resize to a square and normalise with the statistics the backbone was trained with."""
    shrinking = max(image.shape[:2]) > size
    method = cv2.INTER_AREA if shrinking else cv2.INTER_CUBIC
    resized = cv2.resize(image, (size, size), interpolation=method)
    scaled = (resized.astype(np.float32) / 255.0 - _MEAN) / _STD
    return scaled.transpose(2, 0, 1)
