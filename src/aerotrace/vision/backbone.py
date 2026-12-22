"""Run the exported DINOv2 network with ONNX Runtime (no PyTorch needed)."""

from pathlib import Path

import numpy as np
import onnxruntime as ort

from aerotrace.vision.patchcore import l2_normalise, neighbourhood_average
from aerotrace.vision.types import PATCH, FloatArray


class OnnxBackbone:
    def __init__(self, path: Path, threads: int = 0) -> None:
        options = ort.SessionOptions()
        options.intra_op_num_threads = threads
        self.session = ort.InferenceSession(
            str(path), sess_options=options, providers=["CPUExecutionProvider"]
        )

    def __call__(self, batch: FloatArray) -> tuple[FloatArray, FloatArray]:
        """Return raw patch vectors (n, grid*grid, d) and whole-image vectors (n, d)."""
        patches, cls = self.session.run(None, {"image": batch.astype(np.float32)})
        return np.asarray(patches), np.asarray(cls)


def prepare(patches: FloatArray, cls: FloatArray, size: int) -> tuple[FloatArray, FloatArray]:
    """Post-process one image's output the same way for the memory bank and for scoring."""
    grid = size // PATCH
    return l2_normalise(neighbourhood_average(patches, grid)), l2_normalise(cls)
