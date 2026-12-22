"""Build the release the application serves: ONNX backbone, memory banks, calibration, prototypes.

After the memory bank is chosen, everything runs through the same ONNX code the application uses,
so calibration describes the system that is really deployed.
"""

import json
import shutil
from pathlib import Path
from typing import Any

import numpy as np

from aerotrace.config import ROOT, get_settings
from aerotrace.training.export import export_backbone, make_int8
from aerotrace.training.splits import Item, load_manifest
from aerotrace.uncertainty.conformal import threshold
from aerotrace.vision import defect_type, quality
from aerotrace.vision.backbone import Features, OnnxBackbone
from aerotrace.vision.detector import CategoryConfig, folder_version
from aerotrace.vision.metrics import best_f1_threshold
from aerotrace.vision.patchcore import score_patches, upsample
from aerotrace.vision.preprocess import load_rgb
from aerotrace.vision.types import CATEGORIES, PATCH, FloatArray

CONFIG = ROOT / "evals" / "configs" / "vision.json"


def embed(backbone: OnnxBackbone, items: list[Item], size: int) -> list[Features]:
    return [backbone.features(load_rgb(item.file), size) for item in items]


def choose_type_threshold(
    support: FloatArray, support_labels: list[str], val: FloatArray, val_labels: list[str]
) -> tuple[float, dict[str, float]]:
    """Pick the similarity limit that best keeps known types right and rejects unseen ones.

    Unseen types are simulated by hiding each type in turn. Uses support and val only.
    """
    known, unseen = [], []
    prototypes, names, centre = defect_type.make_prototypes(support, support_labels)
    for vector, label in zip(val, val_labels, strict=True):
        s = defect_type.classify(vector, prototypes, names, centre, -1.0)
        known.append((s.similarity, s.label == label))
    for hidden in names:
        keep = [i for i, label in enumerate(support_labels) if label != hidden]
        p, n, c = defect_type.make_prototypes(support[keep], [support_labels[i] for i in keep])
        unseen += [
            defect_type.classify(v, p, n, c, -1.0).similarity
            for v, label in zip(val, val_labels, strict=True)
            if label == hidden
        ]
    candidates = np.linspace(-0.2, 0.95, 116)
    kept = np.array([np.mean([ok and s >= t for s, ok in known]) for t in candidates])
    refused = np.array([np.mean([s < t for s in unseen]) for t in candidates])
    best = int(np.argmax(kept + refused))
    return float(candidates[best]), {
        "accuracy_without_unknown": round(float(np.mean([ok for _, ok in known])), 4),
        "known_types_correct": round(float(kept[best]), 4),
        "unseen_types_refused": round(float(refused[best]), 4),
        "val_images": len(known),
    }


def build(variant: str | None = None) -> dict[str, Any]:
    import torch

    from aerotrace.training.coreset import greedy_coreset
    from aerotrace.training.features import DEVICE
    from aerotrace.training.tune import load_masks

    settings = json.loads(CONFIG.read_text())
    variant = variant or settings["precision"]
    size, layers = settings["size"], settings["layers"]
    models = get_settings().models_dir
    models.mkdir(exist_ok=True)
    backbone_file = models / f"dinov2_s_{size}_{variant}.onnx"
    fp32 = models / f"dinov2_s_{size}_fp32.onnx"
    parity = export_backbone(size, layers, fp32)
    if variant == "int8":
        make_int8(fp32, backbone_file)
    backbone = OnnxBackbone(backbone_file)
    grid = size // PATCH
    summary: dict[str, Any] = {"onnx_parity": parity, "categories": {}}

    for category in CATEGORIES:
        options = settings["categories"][category]
        folder = models / category
        shutil.rmtree(folder, ignore_errors=True)
        folder.mkdir()

        fit = load_manifest(category, "fit")
        found = embed(backbone, fit, size)
        reference = np.stack([f.whole for f in found])
        flat = np.concatenate([f.patches.astype(np.float16) for f in found])
        order = greedy_coreset(torch.from_numpy(flat), options["bank"], DEVICE).numpy()
        bank = flat[order].astype(np.float32)
        del flat, found

        def score(items: list[Item], bank: FloatArray = bank, top: float = options["top_fraction"]):  # type: ignore[no-untyped-def]
            features = embed(backbone, items, size)
            return features, [score_patches(f.patches, bank, grid, top) for f in features]

        calib = load_manifest(category, "calib")
        calib_features, calib_scores = score(calib)
        calibration = np.array([s.image_score for s in calib_scores], dtype=np.float32)

        val = load_manifest(category, "val")
        support = load_manifest(category, "support")
        tuning = val + support
        features, scored = score(tuning)
        heat = [upsample(s.patch_map, 512, 512, sigma=3.0) for s in scored]
        pixel_threshold = best_f1_threshold(heat, load_masks(tuning, 512))

        bad = [i for i, item in enumerate(tuning) if item.defect_type != "good"]
        vectors = {
            i: defect_type.region_embedding(features[i].semantic, scored[i].patch_map) for i in bad
        }
        support_ids = [i for i in bad if i >= len(val)]
        val_ids = [i for i in bad if i < len(val)]
        support_vectors = np.stack([vectors[i] for i in support_ids])
        support_labels = [tuning[i].defect_type for i in support_ids]
        min_similarity, type_report = choose_type_threshold(
            support_vectors,
            support_labels,
            np.stack([vectors[i] for i in val_ids]),
            [tuning[i].defect_type for i in val_ids],
        )
        prototypes, names, centre = defect_type.make_prototypes(support_vectors, support_labels)

        # Leave each reference photo out of its own neighbour search.
        distances = [
            quality.subject_distance(reference[i], np.delete(reference, i, axis=0))
            for i in range(len(reference))
        ]
        limits = quality.learn_limits([quality.measure(load_rgb(i.file)) for i in fit], distances)
        config = CategoryConfig(
            category=category,
            size=size,
            top_fraction=options["top_fraction"],
            alpha=settings["alpha"],
            pixel_threshold=pixel_threshold,
            min_type_similarity=min_similarity,
            type_names=names,
            quality=limits,
        )
        (folder / "config.json").write_text(config.model_dump_json(indent=1))
        np.savez(
            folder / "arrays.npz",
            bank=bank.astype(np.float16),
            reference=reference,
            calibration_scores=calibration,
            calibration_embeddings=np.stack([f.whole for f in calib_features]),
            calibration_statistics=np.array(
                [quality.statistics(quality.measure(load_rgb(i.file))) for i in calib]
            ),
            prototypes=prototypes,
            type_centre=centre,
        )
        summary["categories"][category] = {
            "fit_images": len(fit),
            "bank_vectors": len(bank),
            "calibration_images": len(calib),
            "threshold": round(threshold(calibration, settings["alpha"]), 4),
            "defect_type_validation": type_report,
        }
        print(category, summary["categories"][category])

    files = [
        backbone_file,
        *(models / c / f for c in CATEGORIES for f in ("config.json", "arrays.npz")),
    ]
    release = {
        "version": folder_version(files),
        "backbone": backbone_file.name,
        "categories": list(CATEGORIES),
    }
    (models / "release.json").write_text(json.dumps(release, indent=1))
    summary["model_version"] = release["version"]
    write_report("vision_build.json", summary)
    return summary


def write_report(name: str, content: dict[str, Any]) -> Path:
    path = get_settings().reports_dir / name
    path.write_text(json.dumps(content, indent=1) + "\n", newline="\n")
    return path
