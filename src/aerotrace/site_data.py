"""Recorded cases for the public homepage and demo.

Everything comes from real runs: the photo check, score and outline are computed here by the released
detector, the agent steps come from `evals/samples/recorded_runs.json`, and the passages from the
document index. The demo needs no server, database or language model.
"""

import json
from datetime import datetime
from typing import Any

from PIL import Image
from sqlalchemy import select

from aerotrace import storage
from aerotrace.config import ROOT, get_settings
from aerotrace.samples import FOLDER, RECORDED
from aerotrace.seed import PARTS

IMAGES = ROOT / "frontend" / "public" / "cases"
DATA = ROOT / "frontend" / "src" / "data" / "cases.json"
CASES = {
    "scratched-nut": "nut-scratch.png",
    "good-nut": "nut-good.png",
    "damaged-thread": "screw-thread.png",
    "two-rules": "nut-scratch-3.png",
    "past-cases-disagree": "screw-thread-2.png",
}
LEFT_OUT = ("arguments", "draft")  # internal ids, and drafts that repeat the final report


def _passages() -> dict[str, dict[str, Any]]:
    folder = get_settings().models_dir / "corpus"
    documents = {
        d["id"]: d for d in json.loads((folder / "documents.json").read_text(encoding="utf-8"))
    }
    lines = (folder / "chunks.jsonl").read_text(encoding="utf-8").splitlines()
    chunks = [json.loads(line) for line in lines]
    found = {}
    for i, chunk in enumerate(chunks):
        document = documents[chunk["document_id"]]

        def near(j: int, here: dict[str, Any] = chunk) -> str | None:
            same = 0 <= j < len(chunks) and all(
                chunks[j][k] == here[k] for k in ("document_id", "section")
            )
            return str(chunks[j]["text"]) if same else None

        found[chunk["id"]] = {
            "document": document["id"],
            **{k: document[k] for k in ("title", "edition", "url")},
            **{k: chunk[k] for k in ("section", "page_start", "page_end", "text")},
            "previous": near(i - 1),
            "next": near(i + 1),
        }
    return found


def _step_times(recorded_at: str) -> list[int]:
    """Milliseconds from the first step to each step, as saved when the run was recorded."""
    from aerotrace.db import AgentEvent, AgentRun, session

    with session() as db:
        run = db.scalar(
            select(AgentRun).where(AgentRun.finished_at == datetime.fromisoformat(recorded_at))
        )
        if run is None:
            raise SystemExit("The recorded run is not in this database. Record the samples again.")
        times = [
            e.created_at
            for e in db.scalars(
                select(AgentEvent).where(AgentEvent.run_id == run.id).order_by(AgentEvent.id)
            )
        ]
    return [round((t - times[0]).total_seconds() * 1000) for t in times]


def _known_times() -> dict[str, list[int]]:
    """Times from an earlier export. The database that made the recording may be gone by now."""
    if not DATA.exists():
        return {}
    cases = json.loads(DATA.read_text(encoding="utf-8"))["cases"]
    return {c["run"]["finished_at"]: c["step_ms"] for c in cases if c["run"]}


def _run(row: dict[str, Any]) -> dict[str, Any]:
    events = [
        {
            "id": number,
            "step": e["step"],
            "summary": e["summary"],
            "query": e["detail"].get("arguments", {}).get("query"),
            "detail": {k: v for k, v in e["detail"].items() if k not in LEFT_OUT},
        }
        for number, e in enumerate(row["events"], 1)
    ]
    kept = ("model", "prompt_version", "report", "verification", "usage")
    return {
        "status": "done",
        "mode": "recorded",
        "error": None,
        "finished_at": row["recorded_at"],
        "events": events,
        **{k: row[k] for k in kept},
    }


def _save_images(slug: str, sha256: str) -> None:
    IMAGES.mkdir(parents=True, exist_ok=True)
    photo = Image.open(storage.file_for(sha256, "image") or "").convert("RGB")
    for width in (photo.width, 400):
        height = round(photo.height * width / photo.width)
        name = f"{slug}{'' if width == photo.width else '-small'}.webp"
        photo.resize((width, height), Image.Resampling.LANCZOS).save(
            IMAGES / name, quality=88, method=6
        )
    heat = storage.file_for(sha256, "heatmap")
    if heat:
        # The heatmap is smooth, so half the size loses nothing the eye can see.
        layer = Image.open(heat)
        half = (layer.width // 2, layer.height // 2)
        layer.resize(half, Image.Resampling.BILINEAR).save(
            IMAGES / f"{slug}-heat.webp", quality=70, method=6
        )


def export() -> None:
    from aerotrace.services import get_detector

    detector, passages, known = get_detector(), _passages(), _known_times()
    samples = {
        s["file"]: s for s in json.loads((FOLDER / "samples.json").read_text(encoding="utf-8"))
    }
    runs = {
        (r["image_sha256"], r["part_number"]): r
        for r in json.loads(RECORDED.read_text(encoding="utf-8"))
    }
    parts = {p["part_number"]: p for p in PARTS}
    cases, used = [], {}
    for slug, file in CASES.items():
        part = parts[samples[file]["part_number"]]
        sha256 = storage.save_upload((FOLDER / file).read_bytes())
        result = detector.inspect(storage.read_image(sha256), part["category"])
        if result.heatmap is None or result.mask is None:
            raise SystemExit(f"{file} was not scored.")
        limit = detector.categories[part["category"]].config.pixel_threshold
        storage.save_overlays(sha256, result.heatmap, result.mask, limit)
        _save_images(slug, sha256)
        run = runs.get((sha256, part["part_number"]))
        report = run["report"] if run else None
        for source in report["citations"] if report else []:
            if chunk := source["source"].get("chunk_id"):
                used[chunk] = passages[chunk]
        cases.append(
            {
                "slug": slug,
                "label": samples[file]["label"],
                "part": {**part, "limits": [r.model_dump() for r in part["limits"]]},
                "route": result.finding.route,
                "finding": result.finding.model_dump(mode="json", exclude={"timings_ms"}),
                "outline": storage.outline(sha256),
                "suggested_action": report["recommended_action"] if report else "accept",
                "run": _run(run) if run else None,
                "step_ms": (known.get(run["recorded_at"]) or _step_times(run["recorded_at"]))
                if run
                else [],
            }
        )
        print(slug, result.finding.route, report["recommended_action"] if report else "no agent")
    calibration = {
        name: sorted(round(float(s), 4) for s in model.calibration_scores)
        for name, model in detector.categories.items()
    }
    content = {"calibration": calibration, "passages": used, "cases": cases}
    DATA.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(content, indent=1, ensure_ascii=False, default=str) + "\n"
    DATA.write_text(text, encoding="utf-8", newline="\n")
