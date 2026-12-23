"""The hosted demo depends on recorded runs being found again on another operating system."""

import json

from aerotrace.config import ROOT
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


def test_recorded_runs_belong_to_the_documented_release() -> None:
    versions = {r["vision_model_version"] for r in json.loads(RECORDED.read_text(encoding="utf-8"))}
    card = (ROOT / "docs" / "MODEL_CARD.md").read_text(encoding="utf-8")
    assert len(versions) == 1
    assert f"Release `{versions.pop()}`" in card
