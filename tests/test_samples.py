"""The hosted demo depends on recorded runs being found again on another operating system."""

import json

from aerotrace.samples import FOLDER, RECORDED
from aerotrace.storage import pixel_hash
from aerotrace.vision.preprocess import load_rgb


def test_every_recorded_run_belongs_to_a_sample_photo() -> None:
    samples = json.loads((FOLDER / "samples.json").read_text(encoding="utf-8"))
    known = {
        (pixel_hash(load_rgb((FOLDER / s["file"]).read_bytes())), s["part_number"]) for s in samples
    }
    runs = json.loads(RECORDED.read_text(encoding="utf-8"))
    assert runs
    assert {(r["image_sha256"], r["part_number"]) for r in runs} <= known
