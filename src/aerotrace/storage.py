"""Image files on disk, named by the hash of their pixels."""

import hashlib
import re
from io import BytesIO
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from aerotrace.config import get_settings
from aerotrace.vision.preprocess import load_rgb
from aerotrace.vision.types import BoolArray, ByteArray, FloatArray

ALLOWED_FORMATS = ("PNG", "JPEG", "WEBP", "BMP")
MAX_PIXELS = 40_000_000


class BadImage(ValueError):
    """The upload is not an image we accept. The message is safe to show to the user."""


def _folder() -> Path:
    folder = get_settings().data_dir / "store"
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def _path(sha256: str, kind: str) -> Path:
    if not re.fullmatch(r"[0-9a-f]{64}", sha256):
        raise ValueError("Not a content hash")
    return _folder() / f"{sha256}.{kind}.png"


def pixel_hash(pixels: ByteArray) -> str:
    """The same picture gives the same hash on every system. PNG files do not: compression differs."""
    return hashlib.sha256(f"{pixels.shape}".encode() + pixels.tobytes()).hexdigest()


def save_upload(content: bytes) -> str:
    """Check, decode and re-encode an upload. Re-encoding drops metadata and hidden payloads."""
    try:
        # Only these parsers run. Files in any other format are never opened.
        with Image.open(BytesIO(content), formats=ALLOWED_FORMATS) as image:
            if image.width * image.height > MAX_PIXELS:
                raise BadImage("The image has too many pixels (limit 40 megapixels).")
        pixels = load_rgb(content)
    except BadImage:
        raise
    except Exception as error:
        raise BadImage("The file could not be read as a PNG, JPEG, WebP or BMP image.") from error
    sha256 = pixel_hash(pixels)
    target = _path(sha256, "image")
    if not target.exists():
        Image.fromarray(pixels).save(target, "PNG", compress_level=3)
    return sha256


def thumbnail(sha256: str, side: int = 144) -> bytes | None:
    """A small copy for lists."""
    path = file_for(sha256, "image")
    if path is None:
        return None
    with Image.open(path) as image:
        small = image.convert("RGB")
        small.thumbnail((side, side))
        out = BytesIO()
        small.save(out, "WEBP", quality=80)
    return out.getvalue()


def read_image(sha256: str) -> ByteArray:
    return load_rgb(_path(sha256, "image"))


def file_for(sha256: str, kind: str) -> Path | None:
    path = _path(sha256, kind)
    return path if path.exists() else None


# Dark blue through amber to white: ordered in lightness, readable with colour blindness.
_STOPS = np.array([0.0, 0.35, 0.6, 0.8, 1.0])
_COLOURS = np.array([[12, 30, 66], [32, 96, 146], [226, 148, 38], [250, 204, 92], [255, 250, 230]])


def save_overlays(sha256: str, heatmap: FloatArray, mask: BoolArray, threshold: float) -> None:
    """Heatmap as a transparent colour layer, and the mask as an outline layer.

    The colour scale is fixed per part category (0 to twice the pixel threshold), so colours mean
    the same thing on every image.
    """
    level = np.clip(heatmap / (2 * threshold), 0, 1)
    layer = np.empty((*heatmap.shape, 4), dtype=np.uint8)
    for channel in range(3):
        layer[:, :, channel] = np.interp(level, _STOPS, _COLOURS[:, channel])
    layer[:, :, 3] = np.clip((level - 0.2) / 0.3, 0, 1) * 235
    Image.fromarray(layer).save(_path(sha256, "heatmap"))

    outline = np.zeros((*mask.shape, 4), dtype=np.uint8)
    contours, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    width = max(2, round(max(mask.shape) / 300))
    cv2.drawContours(outline, contours, -1, (224, 62, 32, 255), width)
    Image.fromarray(outline).save(_path(sha256, "mask"))


def outline(sha256: str) -> dict[str, object] | None:
    """The outline layer as line paths, so the interface can draw it sharply at any size."""
    path = file_for(sha256, "mask")
    if path is None:
        return None
    layer = np.asarray(Image.open(path))
    marked = (layer[:, :, 3] > 0).astype(np.uint8)
    contours, _ = cv2.findContours(marked, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    paths = []
    for contour in sorted(contours, key=cv2.contourArea, reverse=True):
        points = cv2.approxPolyDP(contour, 1.0, True)[:, 0, :]
        paths.append("M" + "L".join(f"{x} {y}" for x, y in points) + "Z")
    return {"width": int(layer.shape[1]), "height": int(layer.shape[0]), "paths": paths}
