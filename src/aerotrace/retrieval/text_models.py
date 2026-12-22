"""Small text models that run on the CPU through ONNX Runtime."""

from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Padding, Tokenizer, Truncation

from aerotrace.vision.patchcore import l2_normalise
from aerotrace.vision.types import FloatArray

# The embedding model was trained with this prefix on questions (not on passages).
QUERY_PREFIX = "Represent this sentence for searching relevant passages: "


class _TextModel:
    def __init__(self, folder: Path, max_tokens: int) -> None:
        self.tokenizer = Tokenizer.from_file(folder / "tokenizer.json").compile()
        self.truncation = Truncation(max_tokens)
        self.session = ort.InferenceSession(
            str(folder / "model.onnx"), providers=["CPUExecutionProvider"]
        )
        self.inputs = {i.name for i in self.session.get_inputs()}

    def run(self, texts: list[str] | list[tuple[str, str]]) -> FloatArray:
        # Documents are untrusted: text that spells a control token such as [SEP] stays plain text.
        encoded = self.tokenizer.encode_batch(
            texts, encode_special_tokens=True, padding=Padding(), truncation=self.truncation
        )
        available = {
            "input_ids": np.array([e.ids for e in encoded], dtype=np.int64),
            "attention_mask": np.array([e.attention_mask for e in encoded], dtype=np.int64),
            "token_type_ids": np.array([e.type_ids for e in encoded], dtype=np.int64),
        }
        output = self.session.run(None, {k: v for k, v in available.items() if k in self.inputs})
        return np.asarray(output[0])


class Embedder(_TextModel):
    """BAAI/bge-small-en-v1.5: text to 384 numbers. Similar meaning gives nearby vectors."""

    def __init__(self, models_dir: Path) -> None:
        super().__init__(models_dir / "bge-small-en-v1.5", max_tokens=512)

    def passages(self, texts: list[str], batch: int = 16) -> FloatArray:
        parts = [self.run(texts[i : i + batch])[:, 0] for i in range(0, len(texts), batch)]
        return l2_normalise(np.concatenate(parts))

    def query(self, text: str) -> FloatArray:
        return np.asarray(self.passages([QUERY_PREFIX + text])[0])


class Reranker(_TextModel):
    """ms-marco-MiniLM-L6-v2: reads a question and a passage together and scores the match."""

    def __init__(self, models_dir: Path) -> None:
        super().__init__(models_dir / "ms-marco-MiniLM-L6-v2", max_tokens=512)

    def score(self, question: str, passages: list[str]) -> FloatArray:
        return np.asarray(self.run([(question, p) for p in passages])[:, 0])
