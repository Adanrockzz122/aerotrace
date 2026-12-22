"""Score our exact splits with anomalib's PatchCore, using its default settings.

Run from the repository root:
    uv run --project benchmarks/anomalib python benchmarks/anomalib/run.py val
"""

import csv
import sys
from pathlib import Path

import cv2
import numpy as np
import torch
from anomalib.models.image.patchcore.torch_model import PatchcoreModel

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw" / "mvtec"
MEAN = np.array([0.485, 0.456, 0.406], np.float32)
STD = np.array([0.229, 0.224, 0.225], np.float32)
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"


def load(path: str) -> torch.Tensor:
    """anomalib's default PatchCore input: resize to 256, centre crop to 224."""
    image = cv2.cvtColor(cv2.imread(str(RAW / path)), cv2.COLOR_BGR2RGB)
    image = cv2.resize(image, (256, 256), interpolation=cv2.INTER_AREA)[16:240, 16:240]
    return torch.from_numpy(((image / 255.0 - MEAN) / STD).astype(np.float32)).permute(2, 0, 1)


def main(split: str) -> None:
    with (ROOT / "evals" / "manifests" / "mvtec_splits.csv").open(newline="") as handle:
        rows = list(csv.DictReader(handle))
    target = ROOT / "data" / "benchmarks"
    target.mkdir(parents=True, exist_ok=True)
    for category in ("metal_nut", "screw"):
        torch.manual_seed(0)
        model = PatchcoreModel(layers=["layer2", "layer3"]).to(DEVICE).train()
        model.feature_extractor.eval()
        fit = [r["path"] for r in rows if r["category"] == category and r["split"] == "fit"]
        for path in fit:
            model(load(path)[None].to(DEVICE))
        model.subsample_embedding(sampling_ratio=0.1)
        model.eval()
        paths = [r["path"] for r in rows if r["category"] == category and r["split"] == split]
        scores, maps = [], []
        for path in paths:
            output = model(load(path)[None].to(DEVICE))
            scores.append(float(output.pred_score))
            small = output.anomaly_map[0, 0].cpu().numpy()
            # Put the centre crop back into the full frame, then match our 512 px evaluation maps.
            full = np.full((256, 256), small.min(), np.float32)
            full[16:240, 16:240] = small
            maps.append(cv2.resize(full, (512, 512)).astype(np.float16))
        name = target / f"anomalib_{category}_{split}.npz"
        np.savez_compressed(name, paths=paths, scores=np.array(scores), maps=np.stack(maps))
        print(category, split, len(paths), "images,", len(model.memory_bank), "bank vectors")


if __name__ == "__main__":
    main(sys.argv[1])
