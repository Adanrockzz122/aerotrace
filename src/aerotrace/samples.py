"""Sample photos for the Inspect page, and recorded agent runs for hosts without a language model.

A recording is a real run made on this machine. It is only shown for the same photo, the same part
and the same vision model, and the interface labels it "Recorded run".
"""

import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from aerotrace.config import ROOT
from aerotrace.db import AgentEvent, AgentRun, Inspection, now, session

FOLDER = ROOT / "evals" / "samples"
RECORDED = FOLDER / "recorded_runs.json"

# Chosen so that every situation appears, not as a measure of accuracy.
# (file, category, defect type, position in the validation list, part, label, note)
WANTED = [
    ("nut-scratch.png", "metal_nut", "scratch", 0, "MN-1042", "Scratched nut", "Rules on file"),
    ("nut-stain.png", "metal_nut", "color", 0, "MN-1042", "Stained nut", "Type not recognised"),
    ("nut-bent.png", "metal_nut", "bent", 0, "MN-2210", "Bent nut", "Rules on file"),
    ("nut-scratch-2.png", "metal_nut", "scratch", 3, "MN-3300", "Scratched prototype nut", "No rules on file"),
    ("nut-scratch-3.png", "metal_nut", "scratch", 4, "MN-4105", "Scratched nut, two suppliers", "Rules disagree"),
    ("nut-good.png", "metal_nut", "good", 0, "MN-1042", "Good nut", "No known defect"),
    ("nut-blurred.png", "metal_nut", "good", 1, "MN-1042", "Blurred photo", "Altered copy"),
    ("screw-thread.png", "screw", "thread_top", 1, "SC-0417", "Damaged thread", "Rules on file"),
    ("screw-thread-2.png", "screw", "thread_top", 0, "SC-0718", "Damaged thread, spacer screw", "Past cases disagree"),
    ("screw-head.png", "screw", "scratch_head", 3, "SC-0522", "Scratched screw head", "No rule for this defect"),
    ("screw-tip.png", "screw", "manipulated_front", 0, "SC-0417", "Altered screw tip", "Rules on file"),
    ("screw-good.png", "screw", "good", 0, "SC-0417", "Good screw", "No known defect"),
]  # fmt: skip
NOTICE = """These photos come from the MVTec Anomaly Detection dataset (metal_nut and screw), validation part of
our split. Copyright MVTec Software GmbH, licence CC BY-NC-SA 4.0:
https://creativecommons.org/licenses/by-nc-sa/4.0/

nut-blurred.png is an altered copy (blurred). The others are resized to 700 px.

Paul Bergmann, Kilian Batzner, Michael Fauser, David Sattlegger, Carsten Steger: "The MVTec Anomaly
Detection Dataset", International Journal of Computer Vision 129, 2021.
"""


def make_samples() -> None:
    import cv2
    from PIL import Image

    from aerotrace.training.splits import load_manifest
    from aerotrace.vision.preprocess import load_rgb

    FOLDER.mkdir(parents=True, exist_ok=True)
    listed = []
    for file, category, kind, position, part, label, note in WANTED:
        items = [i for i in load_manifest(category, "val") if i.defect_type == kind]
        image = load_rgb(items[position].file)
        if max(image.shape[:2]) > 700:
            scale = 700 / max(image.shape[:2])
            size = (round(image.shape[1] * scale), round(image.shape[0] * scale))
            image = cv2.resize(image, size, interpolation=cv2.INTER_AREA)  # type: ignore[assignment]
        if note == "Altered copy":
            image = cv2.GaussianBlur(image, (0, 0), 8.0)  # type: ignore[assignment]
        Image.fromarray(image).save(FOLDER / file, optimize=True)
        listed.append({"file": file, "part_number": part, "label": label, "note": note})
    text = json.dumps(listed, indent=1) + "\n"
    (FOLDER / "samples.json").write_text(text, encoding="utf-8", newline="\n")
    (FOLDER / "NOTICE.txt").write_text(NOTICE, encoding="utf-8", newline="\n")
    print(f"{len(listed)} samples")


def record_samples() -> None:
    """Inspect every sample with the live model and save the finished runs."""
    from aerotrace import services, storage

    runs: list[dict[str, Any]] = []
    for sample in json.loads((FOLDER / "samples.json").read_text(encoding="utf-8")):
        sha256 = storage.save_upload((FOLDER / sample["file"]).read_bytes())
        with session() as db:
            inspection = services.create_inspection(
                db, user="recorder", part_number=sample["part_number"], sha256=sha256,
                name=sample["file"], source="sample",
            )  # fmt: skip
            case = inspection.id
        services.run_vision(case)
        with session() as db:
            run = services.latest_run(db, case)
            run_id = run.id if run else None
        if run_id is None:
            continue
        services.run_agent(run_id)
        with session() as db:
            runs.append(_export(db, db.get_one(AgentRun, run_id), db.get_one(Inspection, case)))
        print(sample["label"], runs[-1]["report"]["recommended_action"])
    text = json.dumps(runs, indent=1, ensure_ascii=False) + "\n"
    RECORDED.write_text(text, encoding="utf-8", newline="\n")


def _export(db: Session, run: AgentRun, inspection: Inspection) -> dict[str, Any]:
    events = db.scalars(
        select(AgentEvent).where(AgentEvent.run_id == run.id).order_by(AgentEvent.id)
    )
    return {
        "image_sha256": inspection.image_sha256,
        "part_number": inspection.part_number,
        "vision_model_version": inspection.model_version,
        "recorded_at": run.finished_at.isoformat() if run.finished_at else None,
        "model": run.model,
        "prompt_version": run.prompt_version,
        "report": run.report,
        "verification": run.verification,
        "usage": run.usage,
        "events": [{"step": e.step, "summary": e.summary, "detail": e.detail} for e in events],
    }


def attach_recorded_run(db: Session, inspection: Inspection) -> AgentRun | None:
    """Add the recorded run for exactly this photo, part and vision model, if there is one."""
    if not RECORDED.exists():
        return None
    wanted = (inspection.image_sha256, inspection.part_number, inspection.model_version)
    for row in json.loads(RECORDED.read_text(encoding="utf-8")):
        if (row["image_sha256"], row["part_number"], row["vision_model_version"]) != wanted:
            continue
        run = AgentRun(
            inspection_id=inspection.id,
            status="done",
            mode="recorded",
            finished_at=now(),
            **{k: row[k] for k in ("model", "prompt_version", "report", "verification", "usage")},
        )
        db.add(run)
        db.flush()
        db.add_all(AgentEvent(run_id=run.id, **event) for event in row["events"])
        return run
    return None
