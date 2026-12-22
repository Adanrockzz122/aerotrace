"""Demo data: parts with acceptance limits, past cases, users, and the document passages.

Parts, limits and past cases are synthetic and marked so. Real ones are not public. The acceptance
limits were invented to exercise the system. They have no engineering meaning.
"""

import json
import random
import secrets
from datetime import date, timedelta
from typing import Any

import numpy as np
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from aerotrace.agent.schemas import Action, PartLimit
from aerotrace.api.security import ROLES, hasher
from aerotrace.config import get_settings
from aerotrace.db import Chunk, Document, Part, PastCase, User, session

SEED = 7

# Invented for this demo. The areas sit inside the range measured on validation photos, so both
# outcomes occur. One rule per defect type: (largest area in percent of the photo, action within, action beyond).
RULES: dict[str, tuple[float | None, Action, Action, str]] = {
    "scratch": (8.0, "accept", "rework", "Scratches covering up to 8.0% of the image area are accepted. Larger scratches go to rework."),
    "color": (3.0, "accept", "rework", "Discoloration covering up to 3.0% of the image area is accepted. Larger areas go to rework for cleaning and replating."),
    "bent": (None, "reject", "reject", "Bent nuts are rejected at any size."),
    "flip": (None, "rework", "rework", "Nuts found upside down go to rework to be turned over and inspected again."),
    "scratch_head": (0.6, "accept", "rework", "Scratches on the screw head covering up to 0.6% of the image area are accepted. Larger scratches go to rework."),
    "scratch_neck": (0.7, "accept", "reject", "Scratches on the screw neck covering up to 0.7% of the image area are accepted. Larger scratches are rejected."),
    "thread_side": (None, "reject", "reject", "Damage on the side of the thread is rejected at any size."),
    "thread_top": (None, "reject", "reject", "Damage on the crest of the thread is rejected at any size."),
    "manipulated_front": (None, "reject", "reject", "Screws with a damaged or altered tip are rejected at any size."),
}  # fmt: skip


def rule(defect_type: str) -> PartLimit:
    limit, within, beyond, text = RULES[defect_type]
    return PartLimit(
        defect_type=defect_type,
        max_area_percent=limit,
        action_within=within,
        action_beyond=beyond,
        rule=text,
    )


NUT_TYPES = ("scratch", "color", "bent", "flip")
SCREW_TYPES = ("scratch_head", "scratch_neck", "thread_side", "thread_top", "manipulated_front")
PARTS: list[dict[str, Any]] = [
    {
        "part_number": "MN-1042",
        "name": "Lobed lock nut",
        "category": "metal_nut",
        "material": "carbon steel, zinc plated",
        "description": "Holds brackets on ground equipment.",
        "limits": [rule(t) for t in NUT_TYPES],
    },
    {
        "part_number": "MN-2210",
        "name": "Lobed lock nut, bearing housing",
        "category": "metal_nut",
        "material": "alloy steel, cadmium plated",
        "description": "Holds a bearing housing cover. Rules cover shape only.",
        "limits": [rule("bent"), rule("flip")],
    },
    {
        "part_number": "MN-3300",
        "name": "Lobed lock nut, prototype",
        "category": "metal_nut",
        "material": "corrosion resistant steel",
        "description": "Prototype part. The drawing is not released yet.",
        "limits": [],
    },
    {
        "part_number": "MN-4105",
        "name": "Lobed lock nut, dual source",
        "category": "metal_nut",
        "material": "carbon steel, zinc plated",
        "description": "Made by two suppliers under two inspection sheets.",
        "limits": [
            rule("scratch"),
            PartLimit(
                defect_type="scratch",
                max_area_percent=None,
                action_within="reject",
                action_beyond="reject",
                rule="Inspection sheet B: any visible scratch is rejected.",
            ),
            rule("bent"),
        ],
    },
    {
        "part_number": "SC-0417",
        "name": "Countersunk screw",
        "category": "screw",
        "material": "carbon steel, zinc plated",
        "description": "General fastening of covers.",
        "limits": [rule(t) for t in SCREW_TYPES],
    },
    {
        "part_number": "SC-0522",
        "name": "Countersunk screw, panel",
        "category": "screw",
        "material": "corrosion resistant steel",
        "description": "Holds access panels. Rules cover the thread and tip only.",
        "limits": [rule("thread_side"), rule("thread_top"), rule("manipulated_front")],
    },
    {
        "part_number": "SC-0630",
        "name": "Countersunk screw, trial batch",
        "category": "screw",
        "material": "alloy steel",
        "description": "Trial batch from a new supplier. Limits are not agreed yet.",
        "limits": [],
    },
    {
        "part_number": "SC-0718",
        "name": "Countersunk screw, spacer",
        "category": "screw",
        "material": "carbon steel, zinc plated",
        "description": "Holds a spacer in place. The rule for thread marks was relaxed recently.",
        "limits": [
            PartLimit(
                defect_type=t,
                max_area_percent=None,
                action_within="accept",
                action_beyond="accept",
                rule=f"Damage on the {where} of the thread is accepted on this part at any size.",
            )
            for t, where in (("thread_side", "side"), ("thread_top", "crest"))
        ],
    },
]

# For each defect type: what was seen, and what was found to be the cause.
STORIES: dict[str, tuple[list[str], list[str]]] = {
    "scratch": (
        ["Long scratch across the bearing face.", "Several fine parallel scratches near the bore.", "Curved scratch on one lobe."],
        ["Parts rubbed together in a bulk container without separators.", "A worn feeder rail touched the face.", "A metal hand tool slipped during sorting."],
    ),
    "color": (
        ["Dark stain on the bearing face.", "Reddish discoloration around the bore.", "Blotchy finish over two lobes."],
        ["Rinse water was not removed before drying.", "Storage in humid air without corrosion inhibitor.", "Uneven current during plating."],
    ),
    "bent": (
        ["One lobe bent out of plane.", "Rim deformed on one side.", "Two lobes bent upward."],
        ["The nut was clamped off centre in a fixture.", "A pallet edge struck the part.", "The nut was tightened far beyond its torque."],
    ),
    "flip": (
        ["Nut placed upside down on the tray.", "Reverse face up, no other damage.", "Nut turned over at the feeder exit."],
        ["The feeder sensor was out of adjustment.", "The tray was loaded by hand without a guide.", "A worn track let parts roll over."],
    ),
    "scratch_head": (
        ["Scratch across the flat of the head.", "Two short scratches at the edge of the recess.", "Scuffed area on the head."],
        ["The driver bit slipped out of the recess.", "Heads rubbed together during tumbling.", "A worn bit was used for test assembly."],
    ),
    "scratch_neck": (
        ["Score mark around the neck under the head.", "Single deep scratch along the neck.", "Fine scratches below the head."],
        ["The gripper jaw was worn.", "A burr on the guide bush scored the neck.", "Swarf was trapped in the collet."],
    ),
    "thread_side": (
        ["Dent in the flank of the third thread.", "Material folded over on the thread flank.", "Nick on the side of two threads."],
        ["Screws fell onto each other from the rolling machine.", "The rolling die had a chipped edge.", "Hard contact with the container wall."],
    ),
    "thread_top": (
        ["Flattened crest over two threads.", "Chipped crest near the middle.", "Crest missing over a short length."],
        ["The blank was slightly undersized for the die.", "The thread hit a hard edge during transport.", "Wear of the thread rolling die."],
    ),
    "manipulated_front": (
        ["Tip cut off at an angle.", "Tip flattened and bent.", "Point rounded and shortened."],
        ["The pinch-off tool was worn.", "The screw was driven into hardened material and removed.", "The tip struck the end stop."],
    ),
}  # fmt: skip
CASES_PER_TYPE = 6


def make_past_cases() -> list[PastCase]:
    rng = random.Random(SEED)  # noqa: S311 - reproducible demo data, not security
    cases: list[PastCase] = []
    for category, types in (("metal_nut", NUT_TYPES), ("screw", SCREW_TYPES)):
        for kind in types:
            limit = rule(kind)
            summaries, causes = STORIES[kind]
            typical = limit.max_area_percent or (8.0 if category == "metal_nut" else 0.8)
            for number in range(CASES_PER_TYPE):
                # Half of the cases are below the limit and half above it.
                share = rng.uniform(0.2, 0.9) if number % 2 else rng.uniform(1.15, 2.5)
                area = round(typical * share, 2)
                within = limit.max_area_percent is None or area <= limit.max_area_percent
                closed = date(2024, 1, 8) + timedelta(days=rng.randrange(1000))
                cases.append(
                    PastCase(
                        case_number=f"PC-{len(cases) + 1:03d}",
                        category=category,
                        defect_type=kind,
                        summary=summaries[number % 3],
                        cause=causes[(number + number // 3) % 3],
                        action=limit.action_within if within else limit.action_beyond,
                        area_percent=area,
                        closed_on=closed.isoformat(),
                        synthetic=True,
                    )
                )
    return cases


def seed_parts_and_cases(db: Session) -> None:
    for row in PARTS:
        db.merge(Part(**{**row, "limits": [r.model_dump() for r in row["limits"]]}))
    db.execute(delete(PastCase))
    db.add_all(make_past_cases())


def seed_users(db: Session, password: str) -> None:
    for role in ROLES:
        user = db.scalar(select(User).where(User.username == role))
        if user is None:
            db.add(User(username=role, role=role, password_hash=hasher.hash(password)))
        else:
            user.password_hash = hasher.hash(password)


def seed_documents(db: Session) -> int:
    folder = get_settings().models_dir / "corpus"
    documents = json.loads((folder / "documents.json").read_text(encoding="utf-8"))
    lines = (folder / "chunks.jsonl").read_text(encoding="utf-8").splitlines()
    if db.scalar(select(func.count()).select_from(Chunk)) == len(lines):
        return len(lines)
    vectors = np.load(folder / "embeddings.npy").astype(np.float32)
    db.execute(delete(Chunk))
    for document in documents:
        db.merge(Document(**document))
    db.flush()
    rows = [
        {**json.loads(line), "embedding": vector}
        for line, vector in zip(lines, vectors, strict=True)
    ]
    for start in range(0, len(rows), 500):
        db.execute(Chunk.__table__.insert(), rows[start : start + 500])  # type: ignore[attr-defined]
    return len(rows)


def seed() -> None:
    """Safe to run again: it updates demo records and leaves inspections alone."""
    configured = get_settings().demo_password.get_secret_value()
    password = configured or secrets.token_urlsafe(9)
    with session() as db:
        seed_parts_and_cases(db)
        seed_users(db, password)
        passages = seed_documents(db)
    print(f"{len(PARTS)} parts, {len(STORIES) * CASES_PER_TYPE} past cases, {passages} passages")
    print(f"users: {', '.join(ROLES)}")
    if not configured:
        print(f"password for all three: {password}  (set AEROTRACE_DEMO_PASSWORD to choose one)")
