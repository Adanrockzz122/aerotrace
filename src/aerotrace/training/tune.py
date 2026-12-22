"""Choose the vision settings on the validation split. Never touches calib or test images."""

import itertools
import json
import time

import numpy as np
import torch

from aerotrace.config import get_settings
from aerotrace.training.coreset import greedy_coreset
from aerotrace.training.features import DEVICE, PatchFeatures, extract
from aerotrace.training.splits import load_manifest
from aerotrace.vision.metrics import aupro, auroc
from aerotrace.vision.patchcore import upsample
from aerotrace.vision.preprocess import load_rgb
from aerotrace.vision.types import PATCH, BoolArray, FloatArray

EVAL_SIZE = 256  # pixel metrics while tuning use small maps, for speed
SIZES = {"metal_nut": (448, 672), "screw": (448, 672, 896)}
LAYERS = {"last": (11,), "mid": (7,), "mid+last": (5, 7, 9, 11), "two-thirds": (6, 7, 8)}
BANK_SIZES = (5_000, 20_000)
TOP_FRACTIONS = (0.0, 0.002, 0.01)


@torch.inference_mode()
def distance_maps(patches: torch.Tensor, bank: torch.Tensor, grid: int) -> FloatArray:
    bank = bank.to(DEVICE).float()
    maps = []
    for image in patches:
        similarity = (image.to(DEVICE).float() @ bank.T).amax(1)
        maps.append(torch.sqrt((2 - 2 * similarity).clamp_min(0)).reshape(grid, grid).cpu())
    return torch.stack(maps).numpy()


def image_scores(maps: FloatArray, top_fraction: float) -> FloatArray:
    flat = np.sort(maps.reshape(len(maps), -1), axis=1)
    count = max(1, round(top_fraction * flat.shape[1]))
    return np.asarray(flat[:, -count:].mean(axis=1))


def load_masks(items: list, size: int | None = None) -> list[BoolArray]:  # type: ignore[type-arg]
    import cv2

    masks = []
    for item in items:
        if item.mask_file:
            mask = load_rgb(item.mask_file)[:, :, 0]
            if size:
                mask = cv2.resize(mask, (size, size), interpolation=cv2.INTER_AREA)
            masks.append(mask > 127)
        else:
            shape = (size, size) if size else load_rgb(item.file).shape[:2]
            masks.append(np.zeros(shape, dtype=bool))
    return masks


def run() -> None:
    rows = []
    for category, sizes in SIZES.items():
        fit = load_manifest(category, "fit")
        # Support images are defects too, and the detector never sees them in training.
        val = load_manifest(category, "val", "support")
        is_bad = np.array([i.defect_type != "good" for i in val])
        masks = load_masks(val, EVAL_SIZE)
        for size, (layer_name, layers) in itertools.product(sizes, LAYERS.items()):
            started = time.time()
            grid = size // PATCH
            model = PatchFeatures(size, layers)
            fit_patches, _ = extract(model, fit, size)
            val_patches, _ = extract(model, val, size)
            flat = fit_patches.flatten(0, 1)
            order = greedy_coreset(flat, max(BANK_SIZES), DEVICE)
            for bank_size in BANK_SIZES:
                maps = distance_maps(val_patches, flat[order[:bank_size]], grid)
                heat = [upsample(m, EVAL_SIZE, EVAL_SIZE, sigma=2.0) for m in maps]
                pro = aupro(heat, masks)
                for top in TOP_FRACTIONS:
                    scores = image_scores(maps, top)
                    rows.append(
                        {
                            "category": category,
                            "size": size,
                            "layers": layer_name,
                            "bank": bank_size,
                            "top_fraction": top,
                            "image_auroc": round(auroc(scores[~is_bad], scores[is_bad]), 4),
                            "aupro": round(pro, 4),
                        }
                    )
            best = max(r["image_auroc"] for r in rows[-6:])
            print(category, size, layer_name, best, f"{pro:.3f}", f"{time.time() - started:.0f}s")
            del model, fit_patches, val_patches, flat
            torch.cuda.empty_cache()
    out = get_settings().reports_dir / "vision_tuning.json"
    out.write_text(json.dumps({"split": "val + support", "rows": rows}, indent=1) + "\n")
