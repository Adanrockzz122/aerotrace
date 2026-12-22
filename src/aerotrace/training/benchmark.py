"""Compare ONNX precisions: accuracy on validation, speed, file size and memory on this machine."""

import json
import platform
import subprocess
import sys
from pathlib import Path
from typing import Any

import numpy as np

from aerotrace.config import get_settings
from aerotrace.training.build import CONFIG, embed, write_report
from aerotrace.training.export import make_int8
from aerotrace.training.splits import load_manifest
from aerotrace.vision.backbone import OnnxBackbone
from aerotrace.vision.metrics import auroc
from aerotrace.vision.patchcore import score_patches
from aerotrace.vision.types import CATEGORIES, PATCH

# Runs in a fresh process, so memory use belongs to this model alone.
_PROBE = """
import json, sys, time
from pathlib import Path
import numpy as np, psutil
from aerotrace.cli import full_speed
from aerotrace.vision.backbone import OnnxBackbone
full_speed()
process = psutil.Process()
before = process.memory_info().rss
model = OnnxBackbone(Path(sys.argv[1]))
image = np.random.default_rng(0).normal(size=(1, 3, int(sys.argv[2]), int(sys.argv[2]))).astype("float32")
for _ in range(3): model(image)
times = []
for _ in range(30):
    start = time.perf_counter(); model(image); times.append((time.perf_counter() - start) * 1000)
info = process.memory_info()
peak = getattr(info, "peak_wset", info.rss)
print(json.dumps({"latency_ms_p50": round(float(np.percentile(times, 50)), 1),
    "latency_ms_p95": round(float(np.percentile(times, 95)), 1),
    "peak_memory_mb": round((peak - before) / 1e6)}))
"""


def probe(path: Path, size: int) -> dict[str, float]:
    done = subprocess.run(  # noqa: S603 - fixed command, our own script
        [sys.executable, "-c", _PROBE, str(path), str(size)],
        capture_output=True,
        text=True,
        check=True,
    )
    return dict(json.loads(done.stdout.strip().splitlines()[-1]))


def run() -> dict[str, Any]:
    settings = json.loads(CONFIG.read_text())
    size = settings["size"]
    models = get_settings().models_dir
    files = {name: models / f"dinov2_s_{size}_{name}.onnx" for name in ("fp32", "int8")}
    if not files["int8"].exists():
        make_int8(files["fp32"], files["int8"])
    rows: dict[str, Any] = {}
    for name, path in files.items():
        backbone = OnnxBackbone(path)
        accuracy = {}
        for category in CATEGORIES:
            top = settings["categories"][category]["top_fraction"]
            with np.load(models / category / "arrays.npz") as stored:
                bank = stored["bank"].astype(np.float32)
            items = load_manifest(category, "val", "support")
            bad = np.array([i.defect_type != "good" for i in items])
            features = embed(backbone, items, size)
            scores = np.array(
                [score_patches(f.patches, bank, size // PATCH, top).image_score for f in features]
            )
            accuracy[category] = round(auroc(scores[~bad], scores[bad]), 4)
        rows[name] = {
            "file_mb": round(path.stat().st_size / 1e6, 1),
            "image_auroc": accuracy,
            **probe(path, size),
        }
        print(name, rows[name])
    report = {
        "machine": f"{platform.processor()}, {platform.system()} {platform.release()}, CPU only",
        "input_size": size,
        "note": "Memory bank built with the released precision for both rows. "
        "Scored on the validation photos plus the defect-type examples, so the values differ "
        "from the validation report.",
        "variants": rows,
    }
    write_report("onnx_benchmark.json", report)
    return report
