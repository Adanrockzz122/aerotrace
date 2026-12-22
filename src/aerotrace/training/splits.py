"""Decide which image is used for what, once, and write it down.

| Split   | Contents                       | Used for                                   |
|---------|--------------------------------|--------------------------------------------|
| fit     | good images                    | memory bank and quality-gate reference     |
| calib   | good images                    | conformal false-alarm control only         |
| support | defective images               | few-shot defect-type examples              |
| val     | good and defective images      | every tuning decision                      |
| test    | official good test images, extra held-back good images, defects | final numbers, once |
"""

import csv
import hashlib
import random
from dataclasses import asdict, dataclass, fields
from pathlib import Path

from aerotrace.config import ROOT, get_settings
from aerotrace.vision.types import CATEGORIES

MANIFEST = ROOT / "evals" / "manifests" / "mvtec_splits.csv"
SEED = 20261222
GOOD_COUNTS = {
    "metal_nut": {"calib": 60, "val": 15, "test": 25},
    "screw": {"calib": 80, "val": 20, "test": 40},
}
DEFECTS_PER_TYPE = {"support": 7, "val": 5}  # the rest are test


@dataclass(frozen=True)
class Item:
    category: str
    split: str
    defect_type: str  # "good" for defect-free images
    path: str  # relative to data/raw/mvtec
    mask_path: str
    sha256: str
    origin: str  # official MVTec folder: train or test

    @property
    def file(self) -> Path:
        return get_settings().data_dir / "raw" / "mvtec" / self.path

    @property
    def mask_file(self) -> Path | None:
        root = get_settings().data_dir / "raw" / "mvtec"
        return root / self.mask_path if self.mask_path else None


def build_manifest() -> list[Item]:
    root = get_settings().data_dir / "raw" / "mvtec"
    rng = random.Random(SEED)  # noqa: S311 - reproducible shuffling, not security
    items: list[Item] = []

    def add(split: str, category: str, kind: str, file: Path, origin: str) -> None:
        mask = root / category / "ground_truth" / kind / f"{file.stem}_mask.png"
        items.append(
            Item(
                category=category,
                split=split,
                defect_type=kind,
                path=file.relative_to(root).as_posix(),
                mask_path=mask.relative_to(root).as_posix() if kind != "good" else "",
                sha256=hashlib.sha256(file.read_bytes()).hexdigest(),
                origin=origin,
            )
        )

    for category in CATEGORIES:
        good = sorted((root / category / "train" / "good").glob("*.png"))
        rng.shuffle(good)
        for split, count in GOOD_COUNTS[category].items():
            for file in good[:count]:
                add(split, category, "good", file, "train")
            good = good[count:]
        for file in good:
            add("fit", category, "good", file, "train")
        for folder in sorted((root / category / "test").iterdir()):
            files = sorted(folder.glob("*.png"))
            if folder.name != "good":
                rng.shuffle(files)
                for split, count in DEFECTS_PER_TYPE.items():
                    for file in files[:count]:
                        add(split, category, folder.name, file, "test")
                    files = files[count:]
            for file in files:
                add("test", category, folder.name, file, "test")

    hashes = [i.sha256 for i in items]
    if len(set(hashes)) != len(hashes):
        raise ValueError("Exact duplicate images found: the splits would leak")
    items.sort(key=lambda i: (i.category, i.split, i.defect_type, i.path))
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    with MANIFEST.open("w", newline="") as handle:
        writer = csv.DictWriter(handle, [f.name for f in fields(Item)], lineterminator="\n")
        writer.writeheader()
        writer.writerows(asdict(i) for i in items)
    return items


def load_manifest(category: str | None = None, *splits: str) -> list[Item]:
    with MANIFEST.open(newline="") as handle:
        items = [Item(**row) for row in csv.DictReader(handle)]
    return [
        i
        for i in items
        if (category is None or i.category == category) and (not splits or i.split in splits)
    ]
