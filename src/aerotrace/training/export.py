"""Export the backbone to ONNX, check it against PyTorch, and make smaller variants."""

from pathlib import Path
from typing import Any

import numpy as np
import onnx
import torch

from aerotrace.training.features import PatchFeatures, load_batch
from aerotrace.training.splits import load_manifest
from aerotrace.vision.backbone import OnnxBackbone

# Largest allowed difference in any output value between PyTorch and full-precision ONNX.
TOLERANCE = 1e-2


def remove_build_traces(path: Path) -> None:
    """The exporter stores source lines with full file paths. Without them, every build gives the
    same file, so the same release number, and the file says nothing about the computer."""
    model = onnx.load(path)
    functions = [node for function in model.functions for node in function.node]
    graph = model.graph
    items: list[Any] = [model, graph, *graph.node, *functions]
    for item in [*items, *graph.value_info, *graph.initializer]:
        item.ClearField("metadata_props")
    path.write_bytes(model.SerializeToString(deterministic=True))


def export_backbone(size: int, layers: list[int], target: Path) -> dict[str, float]:
    model = PatchFeatures(size, layers).eval()
    items = load_manifest(None, "val")[::20]
    batch = load_batch(items, size)
    torch.onnx.export(
        model,
        (torch.from_numpy(batch[:2]),),
        str(target),
        input_names=["image"],
        output_names=["patches", "semantic", "whole"],
        dynamic_shapes={"image": {0: torch.export.Dim("batch", min=1, max=32)}},
        dynamo=True,
        external_data=False,
    )
    remove_build_traces(target)
    with torch.inference_mode():
        expected = [t.numpy() for t in model(torch.from_numpy(batch))]
    actual = OnnxBackbone(target)(batch)
    worst = max(float(np.abs(a - b).max()) for a, b in zip(expected, actual, strict=True))
    cosine = min(
        float((a * b).sum(-1).min())
        for a, b in (
            (
                x / np.linalg.norm(x, axis=-1, keepdims=True),
                y / np.linalg.norm(y, axis=-1, keepdims=True),
            )
            for x, y in zip(expected, actual, strict=True)
        )
    )
    if worst > TOLERANCE:
        raise ValueError(f"ONNX differs from PyTorch by {worst:.4f}, above {TOLERANCE}")
    return {
        "images": len(items),
        "max_absolute_difference": worst,
        "min_cosine_similarity": cosine,
        "tolerance": TOLERANCE,
    }


def make_int8(source: Path, target: Path) -> None:
    from onnxruntime.quantization import QuantType, quantize_dynamic

    quantize_dynamic(
        source,
        target,
        weight_type=QuantType.QInt8,
        per_channel=True,
        op_types_to_quantize=["MatMul"],
    )
