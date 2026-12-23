"""The public pages show recorded cases. They must match the reports and give nothing away."""

import json
import re
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from aerotrace import storage

ROOT = Path(__file__).parent.parent
CASES = ROOT / "frontend/src/data/cases.json"


def test_recorded_cases_are_complete() -> None:
    cases = json.loads(CASES.read_text(encoding="utf-8"))["cases"]
    assert len({c["slug"] for c in cases}) == len(cases) >= 3
    for case in cases:
        for kind in ("", "-small", "-heat"):
            assert (ROOT / f"frontend/public/cases/{case['slug']}{kind}.webp").exists()
        run = case.get("run")
        if run is None:
            continue
        known = {c["id"] for c in run["report"]["citations"]}
        report = run["report"]
        claims = [report["finding"], report["action_reason"], *report["evidence"]]
        assert all(set(claim["citations"]) <= known for claim in claims)


def test_public_data_holds_no_private_details() -> None:
    text = CASES.read_text(encoding="utf-8")
    assert not re.search(r"[A-Za-z]:\\\\|/home/|/Users/|password|secret|localhost", text, re.I)


def test_outline_follows_the_marked_regions(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    layer = np.zeros((60, 80, 4), np.uint8)
    layer[10:20, 10:40] = 255
    layer[40:44, 60:66] = 255
    Image.fromarray(layer).save(tmp_path / "mask.png")
    monkeypatch.setattr(storage, "file_for", lambda *_: tmp_path / "mask.png")
    found = storage.outline("any")
    assert found is not None
    assert (found["width"], found["height"]) == (80, 60)
    assert found["paths"] == ["M10 10L10 19L39 19L39 10Z", "M60 40L60 43L65 43L65 40Z"]
