"""Run the exported DINOv2 network with ONNX Runtime (no PyTorch needed)."""

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import onnxruntime as ort

from aerotrace.vision.patchcore import l2_normalise, neighbourhood_average
from aerotrace.vision.preprocess import to_model_input
from aerotrace.vision.types import PATCH, ByteArray, FloatArray


class OnnxBackbone:
    def __init__(self, path: Path, threads: int = 0) -> None:
        options = ort.SessionOptions()
        options.intra_op_num_threads = threads
        self.session = ort.InferenceSession(
            str(path), sess_options=options, providers=["CPUExecutionProvider"]
        )

    def __call__(self, batch: FloatArray) -> list[FloatArray]:
        """Raw patch vectors and last-layer patch vectors (n, patches, d), image vectors (n, d)."""
        outputs = self.session.run(None, {"image": batch.astype(np.float32)})
        return [np.asarray(o) for o in outputs]

    def features(self, image: ByteArray, size: int) -> "Features":
        """One photo in, prepared the same way for building, calibrating and serving."""
        patches, semantic, whole = self(to_model_input(image, size)[None])
        grid = size // PATCH
        return Features(
            patches=l2_normalise(neighbourhood_average(patches[0], grid)),
            semantic=l2_normalise(neighbourhood_average(semantic[0], grid)),
            whole=l2_normalise(whole[0]),
        )


@dataclass(frozen=True)
class Features:
    patches: FloatArray  # several layers averaged: good at "is this patch unusual?"
    semantic: FloatArray  # last layer only: good at "what kind of defect is it?"
    whole: FloatArray  # one vector for the whole photo
