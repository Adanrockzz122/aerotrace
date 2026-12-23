"""HTTP routes. Business rules live in services.py."""

import asyncio
import json
import re
import uuid
from collections.abc import AsyncIterator
from datetime import timedelta
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Form, HTTPException, Query, Request, Response, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import String, cast, func, or_, select
from starlette.concurrency import run_in_threadpool

from aerotrace import audit, services, storage
from aerotrace.api.security import (
    COOKIE,
    AnyUser,
    CurrentUser,
    RateLimiter,
    check_password,
    client_key,
    require,
    start_session,
)
from aerotrace.config import ROOT, get_settings
from aerotrace.db import (
    AgentEvent,
    AgentRun,
    AuditEntry,
    Chunk,
    Document,
    Inspection,
    Part,
    PastCase,
    Review,
    Span,
    now,
    session,
)
from aerotrace.uncertainty.drift import detect_photo_drift
from aerotrace.vision.quality import statistics

router = APIRouter(prefix="/api")
login_limit = RateLimiter(per_minute=6, burst=8)
upload_limit = RateLimiter(per_minute=20, burst=10)
Reviewer = Annotated[CurrentUser, Depends(require("inspector", "manager"))]
Oversight = Annotated[CurrentUser, Depends(require("manager", "engineer"))]
SAMPLES = ROOT / "evals" / "samples"


class LoginInput(BaseModel):
    username: str = Field(max_length=64)
    password: str = Field(max_length=200)


@router.post("/login")
def login(given: LoginInput, request: Request, response: Response) -> CurrentUser:
    login_limit.check(client_key(request))
    user = check_password(given.username.strip().lower(), given.password)
    if user is None:
        raise HTTPException(401, "The user name or password is not correct.")
    start_session(response, user)
    return user


@router.post("/logout", status_code=204)
def logout(response: Response) -> None:
    response.delete_cookie(COOKIE)


@router.get("/me")
def me(user: AnyUser) -> CurrentUser:
    return user


# Inspections -----------------------------------------------------------------------------------


def _samples() -> list[dict[str, Any]]:
    path = SAMPLES / "samples.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else []


@router.get("/setup")
def setup(user: AnyUser) -> dict[str, Any]:
    with session() as db:
        parts = [
            {
                "part_number": p.part_number,
                "name": p.name,
                "category": p.category,
                "synthetic": p.synthetic,
            }
            for p in db.scalars(select(Part).order_by(Part.part_number))
        ]
    return {
        "parts": parts,
        "samples": _samples(),
        "llm_mode": get_settings().llm_mode,
        "max_upload_mb": get_settings().max_upload_mb,
    }


@router.get("/samples/{name}")
def sample_image(name: str, user: AnyUser) -> FileResponse:
    if not any(s["file"] == name for s in _samples()):
        raise HTTPException(404, "No such sample.")
    return FileResponse(SAMPLES / name, headers={"Cache-Control": "private, max-age=86400"})


@router.post("/inspections", status_code=201)
def create(
    user: AnyUser,
    part_number: Annotated[str, Form(max_length=32)],
    file: UploadFile | None = None,
    sample: Annotated[str | None, Form(max_length=100)] = None,
) -> dict[str, str]:
    upload_limit.check(user.username)
    limit = get_settings().max_upload_mb * 1_000_000
    if file is not None:
        content = file.file.read(limit + 1)
        if len(content) > limit:
            raise HTTPException(413, f"The file is larger than {get_settings().max_upload_mb} MB.")
        name, source = Path(file.filename or "upload").name, "upload"
    elif sample and any(s["file"] == sample for s in _samples()):
        content, name, source = (SAMPLES / sample).read_bytes(), sample, "sample"
    else:
        raise HTTPException(422, "Upload an image or choose a sample.")
    sha256 = storage.save_upload(content)
    with session() as db:
        inspection = services.create_inspection(
            db,
            user=user.username,
            part_number=part_number,
            sha256=sha256,
            name=name,
            source=source,
        )
        return {"id": str(inspection.id)}


def _summary(row: Inspection, review: Review | None = None) -> dict[str, Any]:
    finding = row.finding or {}
    return {
        "id": str(row.id),
        "part_number": row.part_number,
        "category": row.category,
        "status": row.status,
        "route": row.route,
        "defect_type": (finding.get("defect_type") or {}).get("label"),
        "p_value": finding.get("p_value"),
        "image_name": row.image_name,
        "source": row.source,
        "created_by": row.created_by,
        "created_at": row.created_at,
        "final_action": review.final_action if review else None,
        "decision": review.decision if review else None,
    }


@router.get("/inspections")
def list_inspections(
    user: AnyUser,
    q: Annotated[str, Query(max_length=100)] = "",
    status: str = "",
    route: str = "",
    category: str = "",
    action: str = "",
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=100)] = 25,
) -> dict[str, Any]:
    query = select(Inspection, Review).outerjoin(Review, Review.inspection_id == Inspection.id)
    for column, value in (
        (Inspection.status, status),
        (Inspection.route, route),
        (Inspection.category, category),
        (Review.final_action, action),
    ):
        if value:
            query = query.where(column == value)
    if q.strip():
        pattern = f"%{re.sub(r'([%_\\])', r'\\\1', q.strip())}%"
        query = query.where(
            or_(
                Inspection.part_number.ilike(pattern),
                Inspection.image_name.ilike(pattern),
                Inspection.created_by.ilike(pattern),
                cast(Inspection.id, String).ilike(pattern),
                Inspection.finding["defect_type"]["label"].astext.ilike(pattern),
                Review.reason.ilike(pattern),
            )
        )
    with session() as db:
        total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
        rows = db.execute(
            query.order_by(Inspection.created_at.desc()).offset((page - 1) * size).limit(size)
        ).all()
        return {
            "total": total,
            "page": page,
            "size": size,
            "items": [_summary(i, r) for i, r in rows],
        }


def _run(run: AgentRun, events: list[AgentEvent]) -> dict[str, Any]:
    return {
        "id": str(run.id),
        "status": run.status,
        "mode": run.mode,
        "model": run.model,
        "prompt_version": run.prompt_version,
        "report": run.report,
        "verification": run.verification,
        "usage": run.usage,
        "error": run.error,
        "created_at": run.created_at,
        "finished_at": run.finished_at,
        "events": [_event(e) for e in events],
    }


def _event(event: AgentEvent) -> dict[str, Any]:
    return {
        "id": event.id,
        "step": event.step,
        "summary": event.summary,
        "detail": event.detail,
        "at": event.created_at.isoformat(),
    }


@router.get("/inspections/{inspection_id}")
def get_inspection(inspection_id: uuid.UUID, user: AnyUser) -> dict[str, Any]:
    with session() as db:
        row = db.get(Inspection, inspection_id)
        if row is None:
            raise HTTPException(404, "This case does not exist.")
        review = db.scalar(select(Review).where(Review.inspection_id == inspection_id))
        run = services.latest_run(db, inspection_id)
        events = (
            list(
                db.scalars(
                    select(AgentEvent).where(AgentEvent.run_id == run.id).order_by(AgentEvent.id)
                )
            )
            if run
            else []
        )
        part = db.get_one(Part, row.part_number)
        report = run.report if run and run.status == "done" else None
        return {
            **_summary(row, review),
            "finding": row.finding,
            "error": row.error,
            "part": {
                "part_number": part.part_number,
                "name": part.name,
                "material": part.material,
                "limits": part.limits,
                "synthetic": part.synthetic,
            },
            "photo": storage.file_for(row.image_sha256, "image") is not None,
            "overlays": storage.file_for(row.image_sha256, "heatmap") is not None,
            "suggested_action": services.suggested_action(row, report),
            "run": _run(run, events) if run else None,
            "review": {
                "decision": review.decision,
                "suggested_action": review.suggested_action,
                "final_action": review.final_action,
                "reason": review.reason,
                "reviewer": review.reviewer,
                "created_at": review.created_at,
                "final_report": review.final_report,
            }
            if review
            else None,
        }


@router.get("/inspections/{inspection_id}/outline")
def inspection_outline(inspection_id: uuid.UUID, user: AnyUser) -> dict[str, Any]:
    with session() as db:
        row = db.get(Inspection, inspection_id)
    found = storage.outline(row.image_sha256) if row else None
    if found is None:
        raise HTTPException(404, "No outline is stored for this case.")
    return found


@router.get("/inspections/{inspection_id}/thumb.webp")
def inspection_thumbnail(inspection_id: uuid.UUID, user: AnyUser) -> Response:
    with session() as db:
        row = db.get(Inspection, inspection_id)
    content = storage.thumbnail(row.image_sha256) if row else None
    if content is None:
        raise HTTPException(404, "This image is not stored any more.")
    return Response(
        content, media_type="image/webp", headers={"Cache-Control": "private, max-age=86400"}
    )


@router.get("/calibration/{category}")
def calibration(category: str, user: AnyUser) -> list[float]:
    """Scores of the good parts that a new score is compared with."""
    model = services.get_detector().categories.get(category)
    if model is None:
        raise HTTPException(404, "No such part type.")
    return sorted(round(float(s), 5) for s in model.calibration_scores)


@router.get("/inspections/{inspection_id}/{kind}.png")
def inspection_file(inspection_id: uuid.UUID, kind: str, user: AnyUser) -> FileResponse:
    if kind not in ("image", "heatmap", "mask"):
        raise HTTPException(404, "No such file.")
    with session() as db:
        row = db.get(Inspection, inspection_id)
    path = storage.file_for(row.image_sha256, kind) if row else None
    if path is None:
        raise HTTPException(404, "This image is not stored any more.")
    return FileResponse(path, headers={"Cache-Control": "private, max-age=3600"})


@router.post("/inspections/{inspection_id}/investigate", status_code=202)
def investigate(inspection_id: uuid.UUID, user: Reviewer) -> dict[str, str]:
    upload_limit.check(user.username)
    with session() as db:
        row = db.get(Inspection, inspection_id, with_for_update=True)
        if row is None:
            raise HTTPException(404, "This case does not exist.")
        return {"run_id": str(services.restart_agent(db, row, user.username).id)}


@router.post("/inspections/{inspection_id}/review", status_code=201)
def review(inspection_id: uuid.UUID, given: services.ReviewInput, user: Reviewer) -> dict[str, str]:
    with session() as db:
        saved = services.submit_review(db, inspection_id, user.username, given)
        return {"decision": saved.decision, "final_action": saved.final_action}


@router.get("/runs/{run_id}/events")
async def run_events(run_id: uuid.UUID, request: Request, user: AnyUser) -> StreamingResponse:
    """Live agent steps as server-sent events."""

    def read(after: int) -> tuple[list[dict[str, Any]], str | None]:
        with session() as db:
            run = db.get(AgentRun, run_id)
            found = db.scalars(
                select(AgentEvent)
                .where(AgentEvent.run_id == run_id, AgentEvent.id > after)
                .order_by(AgentEvent.id)
            )
            return [_event(e) for e in found], run.status if run else None

    async def stream() -> AsyncIterator[str]:
        header = request.headers.get("last-event-id", "0")
        last = int(header) if header.isdigit() else 0
        for tick in range(1200):  # at most ten minutes
            events, status = await run_in_threadpool(read, last)
            for event in events:
                last = event["id"]
                yield f"id: {last}\ndata: {json.dumps(event)}\n\n"
            if status not in ("queued", "running") or await request.is_disconnected():
                yield "event: end\ndata: {}\n\n"
                return
            if tick % 20 == 0:
                yield ": still here\n\n"
            await asyncio.sleep(0.5)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/passages/{chunk_id}")
def passage(chunk_id: str, user: AnyUser) -> dict[str, Any]:
    with session() as db:
        found = db.get(Chunk, chunk_id)
        if found is None:
            raise HTTPException(404, "This passage does not exist.")
        document = db.get_one(Document, found.document_id)
        prefix, number = chunk_id.rsplit(":", 1)
        around = {
            name: db.get(Chunk, f"{prefix}:{int(number) + step:05d}")
            for name, step in (("previous", -1), ("next", 1))
        }
        return {
            "id": found.id,
            "document": document.id,
            "title": document.title,
            "edition": document.edition,
            "url": document.url,
            "section": found.section,
            "page_start": found.page_start,
            "page_end": found.page_end,
            "text": found.text,
            **{
                name: chunk.text if chunk and chunk.section == found.section else None
                for name, chunk in around.items()
            },
        }


@router.get("/past-cases")
def past_cases(
    user: AnyUser,
    q: Annotated[str, Query(max_length=100)] = "",
    category: str = "",
    defect_type: str = "",
    action: str = "",
) -> list[dict[str, Any]]:
    query = select(PastCase).order_by(PastCase.closed_on.desc(), PastCase.case_number)
    for column, value in (
        (PastCase.category, category),
        (PastCase.defect_type, defect_type),
        (PastCase.action, action),
    ):
        if value:
            query = query.where(column == value)
    if q.strip():
        words = func.plainto_tsquery("english", q)
        text = PastCase.case_number + " " + PastCase.summary + " " + PastCase.cause
        query = query.where(func.to_tsvector("english", text).op("@@")(words))
    with session() as db:
        return [
            {
                "case_number": c.case_number,
                "category": c.category,
                "defect_type": c.defect_type,
                "summary": c.summary,
                "cause": c.cause,
                "action": c.action,
                "area_percent": c.area_percent,
                "closed_on": c.closed_on,
                "synthetic": c.synthetic,
            }
            for c in db.scalars(query.limit(200))
        ]


# Oversight -------------------------------------------------------------------------------------


@router.get("/summary")
def summary(user: Oversight) -> dict[str, Any]:
    since = now() - timedelta(days=14)
    with session() as db:
        day = func.date_trunc("day", Inspection.created_at)
        trend = db.execute(
            select(day, Inspection.route, func.count())
            .where(Inspection.created_at >= since, Inspection.route.is_not(None))
            .group_by(day, Inspection.route)
            .order_by(day)
        ).all()
        statuses = db.execute(select(Inspection.status, func.count()).group_by(Inspection.status))
        decisions = db.execute(select(Review.decision, func.count()).group_by(Review.decision))
        label = Inspection.finding["defect_type"]["label"].astext
        types = db.execute(
            select(label, func.count())
            .where(label.is_not(None))
            .group_by(label)
            .order_by(func.count().desc())
        )
        return {
            "trend": [{"day": d.date().isoformat(), "route": r, "count": n} for d, r, n in trend],
            "status": {s: n for s, n in statuses},
            "decisions": {d: n for d, n in decisions},
            "defect_types": [{"label": name, "count": n} for name, n in types],
        }


REPORTS = {
    "vision": "vision_test.json",
    "vision_validation": "vision_val.json",
    "onnx": "onnx_benchmark.json",
    "drift": "drift.json",
    "quality_gate": "quality_gate.json",
    "retrieval": "retrieval.json",
    "agent": "agent_eval.json",
    "verifier": "verifier.json",
    "load": "load_test.json",
}


@router.get("/quality")
def quality(user: Oversight) -> dict[str, Any]:
    """Saved evaluation reports. A report that was never produced is null, not a placeholder."""
    folder = get_settings().reports_dir
    return {
        key: json.loads((folder / name).read_text(encoding="utf-8"))
        if (folder / name).exists()
        else None
        for key, name in REPORTS.items()
    }


@router.get("/drift")
def live_drift(user: Oversight) -> list[dict[str, Any]]:
    """Compare the latest photos of each part category with the calibration photos."""
    import numpy as np

    window, results = 20, []
    with session() as db:
        for name, model in services.get_detector().categories.items():
            rows = db.execute(
                select(Inspection.embedding, Inspection.finding)
                .where(Inspection.category == name, Inspection.embedding.is_not(None))
                .order_by(Inspection.created_at.desc())
                .limit(window)
            ).all()
            result = None
            if len(rows) >= window:
                recent = (
                    np.array([list(e) for e, _ in rows if e is not None]),
                    np.array([statistics(f["quality"]["measurements"]) for _, f in rows if f]),
                )
                reference = (model.calibration_embeddings, model.calibration_statistics)
                result = detect_photo_drift(reference, recent)
            results.append(
                {
                    "category": name,
                    "images": len(rows),
                    "needed": window,
                    "result": result.model_dump() if result else None,
                }
            )
    return results


@router.get("/audit")
def audit_log(
    user: Oversight,
    inspection_id: uuid.UUID | None = None,
    before: Annotated[int | None, Query(ge=1)] = None,
    size: Annotated[int, Query(ge=1, le=200)] = 50,
) -> dict[str, Any]:
    query = select(AuditEntry).order_by(AuditEntry.seq.desc()).limit(size)
    if inspection_id:
        query = query.where(AuditEntry.inspection_id == inspection_id)
    if before:
        query = query.where(AuditEntry.seq < before)
    with session() as db:
        entries = [
            {
                "seq": e.seq,
                "at": e.at,
                "actor": e.actor,
                "event": e.event,
                "inspection_id": str(e.inspection_id) if e.inspection_id else None,
                "payload": e.payload,
                "previous_hash": e.previous_hash,
                "hash": e.hash,
            }
            for e in db.scalars(query)
        ]
        return {"entries": entries, "total": db.scalar(select(func.count(AuditEntry.seq))) or 0}


@router.get("/audit/check")
def audit_check(user: Oversight) -> audit.ChainCheck:
    with session() as db:
        return audit.check_chain(db)


@router.get("/traces")
def traces(user: Oversight) -> dict[str, Any]:
    with session() as db:
        since = now() - timedelta(days=1)
        rows = db.execute(
            select(
                Span.name,
                func.count(),
                func.percentile_cont(0.5).within_group(Span.duration_ms),
                func.percentile_cont(0.95).within_group(Span.duration_ms),
                func.count().filter(Span.ok.is_(False)),
            )
            # The web framework records each request twice more. Those copies say nothing new.
            .where(Span.started_at >= since, Span.name.not_like("fastapi.%"))
            .where(~Span.name.regexp_match("^(GET|POST) [^/]"))
            .group_by(Span.name)
            .order_by(func.count().desc())
            .limit(20)
        ).all()
        roots = db.scalars(
            select(Span)
            .where(Span.parent_id.is_(None), Span.name.in_(("vision.inspect", "agent.run")))
            .order_by(Span.started_at.desc())
            .limit(15)
        ).all()
        return {
            "steps": [
                {"name": n, "count": c, "p50_ms": p50, "p95_ms": p95, "errors": bad}
                for n, c, p50, p95, bad in rows
            ],
            "recent": [
                {
                    "trace_id": s.trace_id,
                    "name": s.name,
                    "started_at": s.started_at,
                    "duration_ms": s.duration_ms,
                    "ok": s.ok,
                    "attributes": s.attributes,
                }
                for s in roots
            ],
        }


@router.get("/traces/{trace_id}")
def one_trace(trace_id: str, user: Oversight) -> list[dict[str, Any]]:
    with session() as db:
        return [
            {
                "span_id": s.span_id,
                "parent_id": s.parent_id,
                "name": s.name,
                "started_at": s.started_at,
                "duration_ms": s.duration_ms,
                "ok": s.ok,
                "attributes": s.attributes,
            }
            for s in db.scalars(
                select(Span).where(Span.trace_id == trace_id).order_by(Span.started_at)
            )
        ]
