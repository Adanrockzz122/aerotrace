"""The complete vision step used by the application: image in, structured finding out."""

import hashlib
import json
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
from pydantic import BaseModel

from aerotrace.uncertainty.conformal import p_value, threshold
from aerotrace.uncertainty.routing import Route, choose_route
from aerotrace.vision import defect_type, quality
from aerotrace.vision.backbone import OnnxBackbone, prepare
from aerotrace.vision.patchcore import score_patches, upsample
from aerotrace.vision.preprocess import to_model_input
from aerotrace.vision.regions import Region, find_regions, make_mask
from aerotrace.vision.types import PATCH, BoolArray, ByteArray, FloatArray


class CategoryConfig(BaseModel):
    """Everything about one part category that is not a large array."""

    category: str
    size: int
    top_fraction: float
    alpha: float
    pixel_threshold: float
    min_type_similarity: float
    type_names: list[str]
    quality: quality.QualityLimits


class Finding(BaseModel):
    category: str
    route: Route
    quality: quality.QualityReport
    score: float | None = None
    threshold: float | None = None
    p_value: float | None = None
    alpha: float
    calibration_size: int
    regions: list[Region] = []
    defect_type: defect_type.TypeSuggestion | None = None
    model_version: str
    timings_ms: dict[str, float] = {}


@dataclass
class Result:
    finding: Finding
    heatmap: FloatArray | None
    mask: BoolArray | None
    embedding: FloatArray | None


@dataclass
class CategoryModel:
    config: CategoryConfig
    bank: FloatArray
    reference: FloatArray  # whole-image vectors of the fit images
    calibration_scores: FloatArray
    calibration_embeddings: FloatArray
    prototypes: FloatArray
    type_centre: FloatArray

    @classmethod
    def load(cls, folder: Path) -> "CategoryModel":
        config = CategoryConfig.model_validate_json((folder / "config.json").read_text())
        with np.load(folder / "arrays.npz") as stored:
            arrays = {name: stored[name].astype(np.float32) for name in stored.files}
        return cls(config=config, **arrays)


class Detector:
    def __init__(self, models_dir: Path) -> None:
        release = json.loads((models_dir / "release.json").read_text())
        self.version: str = release["version"]
        self.backbone = OnnxBackbone(models_dir / release["backbone"])
        self.categories = {
            name: CategoryModel.load(models_dir / name) for name in release["categories"]
        }

    def inspect(self, image: ByteArray, category: str) -> Result:
        model = self.categories[category]
        config = model.config
        base: dict[str, Any] = {
            "category": category,
            "alpha": config.alpha,
            "calibration_size": len(model.calibration_scores),
            "model_version": self.version,
        }
        if problems := quality.check_format(image):
            report = quality.QualityReport(usable=False, problems=problems, measurements={})
            finding = Finding(route=Route.UNUSABLE_IMAGE, quality=report, **base)
            return Result(finding, None, None, None)

        started = time.perf_counter()
        raw_patches, raw_cls = self.backbone(to_model_input(image, config.size)[None])
        patches, cls = prepare(raw_patches[0], raw_cls[0], config.size)
        embedded = time.perf_counter()
        report = quality.assess(
            image, quality.subject_distance(cls, model.reference), config.quality
        )
        timings = {"backbone": round((embedded - started) * 1000, 1)}
        if not report.usable:
            finding = Finding(
                route=Route.UNUSABLE_IMAGE, quality=report, timings_ms=timings, **base
            )
            return Result(finding, None, None, cls)

        scores = score_patches(patches, model.bank, config.size // PATCH, config.top_fraction)
        p = p_value(scores.image_score, model.calibration_scores)
        heatmap = upsample(scores.patch_map, *image.shape[:2])
        mask = make_mask(heatmap, config.pixel_threshold)
        route = choose_route(True, p, config.alpha)
        regions = find_regions(heatmap, mask)
        suggestion = None
        if route is Route.NEEDS_INVESTIGATION:
            suggestion = defect_type.classify(
                defect_type.region_embedding(patches, scores.patch_map),
                model.prototypes,
                config.type_names,
                model.type_centre,
                config.min_type_similarity,
            )
        timings["scoring"] = round((time.perf_counter() - embedded) * 1000, 1)
        finding = Finding(
            route=route,
            quality=report,
            score=round(scores.image_score, 5),
            threshold=round(threshold(model.calibration_scores, config.alpha), 5),
            p_value=round(p, 5),
            regions=regions,
            defect_type=suggestion,
            timings_ms=timings,
            **base,
        )
        return Result(finding, heatmap, mask, cls)


def folder_version(files: list[Path]) -> str:
    digest = hashlib.sha256()
    for file in sorted(files):
        digest.update(file.read_bytes())
    return digest.hexdigest()[:12]
