"""The inspection workflow: create, analyse, investigate, review.

Every state change writes an audit entry in the same transaction.
"""

import logging
import time
import uuid
from functools import lru_cache
from pathlib import Path
from typing import Any

from langgraph.checkpoint.postgres import PostgresSaver
from psycopg import Connection
from psycopg.rows import dict_row
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from aerotrace import audit, storage
from aerotrace.agent.graph import Investigator
from aerotrace.agent.llm import LlmClient, OllamaClient
from aerotrace.agent.prompts import PROMPT_VERSION
from aerotrace.agent.schemas import Action
from aerotrace.agent.toolbox import McpToolbox
from aerotrace.agent.verifier import Entailment
from aerotrace.config import get_settings
from aerotrace.db import AgentEvent, AgentRun, Inspection, Part, Review, now, session
from aerotrace.jobs import enqueue
from aerotrace.observability import telemetry
from aerotrace.observability.telemetry import span
from aerotrace.samples import attach_recorded_run
from aerotrace.uncertainty.routing import Route
from aerotrace.vision.detector import Detector

log = logging.getLogger(__name__)


class WorkflowError(Exception):
    """The request does not fit the state of the case. The message is safe to show."""


@lru_cache
def get_detector() -> Detector:
    return Detector(get_settings().models_dir)


@lru_cache
def get_entailment() -> Entailment:
    return Entailment(get_settings().models_dir)


def make_llm() -> LlmClient:
    settings = get_settings()
    return OllamaClient(settings.ollama_url, settings.llm_model)


# Create ----------------------------------------------------------------------------------------


def create_inspection(
    db: Session, *, user: str, part_number: str, sha256: str, name: str, source: str
) -> Inspection:
    part = db.get(Part, part_number)
    if part is None:
        raise WorkflowError("Choose a part number from the list.")
    inspection = Inspection(
        part_number=part.part_number,
        category=part.category,
        image_sha256=sha256,
        image_name=name[:200],
        source=source,
        created_by=user,
    )
    db.add(inspection)
    db.flush()
    audit.record(
        db,
        user,
        "inspection.created",
        inspection.id,
        {"part_number": part_number, "image_sha256": sha256, "source": source},
    )
    enqueue(db, "vision", inspection.id)
    return inspection


# Analyse ---------------------------------------------------------------------------------------


def run_vision(inspection_id: uuid.UUID) -> None:
    with session() as db:
        inspection = db.get_one(Inspection, inspection_id)
        if inspection.finding is not None:
            return  # already done: the job was retried after a crash
        inspection.status = "processing"
        sha256, category = inspection.image_sha256, inspection.category
    started = time.perf_counter()
    detector = get_detector()
    with span("vision.inspect", category=category, inspection_id=str(inspection_id)) as active:
        result = detector.inspect(storage.read_image(sha256), category)
        finding = result.finding
        active.set_attribute("route", finding.route)
    if result.heatmap is not None and result.mask is not None:
        limit = detector.categories[category].config.pixel_threshold
        storage.save_overlays(sha256, result.heatmap, result.mask, limit)
    with session() as db:
        inspection = db.get_one(Inspection, inspection_id)
        inspection.finding = finding.model_dump(mode="json")
        inspection.route = finding.route
        inspection.model_version = finding.model_version
        inspection.embedding = result.embedding.tolist() if result.embedding is not None else None
        audit.record(
            db,
            "system",
            "vision.completed",
            inspection_id,
            {
                "route": finding.route,
                "score": finding.score,
                "p_value": finding.p_value,
                "model_version": finding.model_version,
            },
        )
        inspection.status = "awaiting_review"
        if finding.route is Route.NEEDS_INVESTIGATION:
            if get_settings().llm_mode == "live":
                start_agent(db, inspection)
            elif run := attach_recorded_run(db, inspection):
                details = {"run_id": str(run.id), "model": run.model}
                audit.record(db, "system", "agent.recorded_run_shown", inspection_id, details)
    telemetry.VISION_SECONDS.observe(time.perf_counter() - started)
    telemetry.INSPECTIONS.labels(category, finding.route).inc()


# Investigate -----------------------------------------------------------------------------------


def start_agent(db: Session, inspection: Inspection) -> AgentRun:
    run = AgentRun(
        inspection_id=inspection.id,
        mode="live",
        model=get_settings().llm_model,
        prompt_version=PROMPT_VERSION,
    )
    db.add(run)
    db.flush()
    inspection.status = "investigating"
    enqueue(db, "agent", run.id)
    return run


def restart_agent(db: Session, inspection: Inspection, user: str) -> AgentRun:
    if get_settings().llm_mode != "live":
        raise WorkflowError("Live investigation is switched off in this demo.")
    if inspection.status != "awaiting_review" or inspection.route != Route.NEEDS_INVESTIGATION:
        raise WorkflowError("Only a flagged case that is waiting for review can be investigated.")
    audit.record(db, user, "agent.restarted", inspection.id, {})
    return start_agent(db, inspection)


def run_agent(run_id: uuid.UUID) -> None:
    with session() as db:
        run = db.get_one(AgentRun, run_id)
        if run.status == "done":
            return
        run.status = "running"
        inspection = db.get_one(Inspection, run.inspection_id)
        inspection_id, part_number = inspection.id, inspection.part_number

    def on_event(step: str, summary: str, detail: dict[str, Any]) -> None:
        with session() as db:
            db.add(AgentEvent(run_id=run_id, step=step, summary=summary[:600], detail=detail))

    settings = get_settings()
    started = time.perf_counter()
    url = settings.database_url.replace("postgresql+psycopg://", "postgresql://")
    with (
        span("agent.run", inspection_id=str(inspection_id), model=settings.llm_model) as active,
        Connection.connect(url, autocommit=True, prepare_threshold=0, row_factory=dict_row) as link,
    ):
        saver = PostgresSaver(link)
        saver.setup()
        investigator = Investigator(
            make_llm(),
            McpToolbox(),
            get_entailment(),
            time_limit_s=settings.agent_timeout_s,
            checkpointer=saver,
            on_event=on_event,
        )
        state = investigator.run(str(inspection_id), part_number, thread_id=str(run_id))
        report = state["report"]
        active.set_attribute("action", report["recommended_action"])
    stopped = state.get("stop_reason", "")
    with session() as db:
        run = db.get_one(AgentRun, run_id)
        run.status = "done"
        run.report = report
        run.verification = state.get("verification")
        run.usage = {**state["usage"], "stop_reason": stopped}
        run.finished_at = now()
        inspection = db.get_one(Inspection, inspection_id)
        inspection.status = "awaiting_review"
        audit.record(
            db,
            "system",
            "agent.completed",
            inspection_id,
            {
                "run_id": str(run_id),
                "model": run.model,
                "prompt_version": run.prompt_version,
                "recommended_action": report["recommended_action"],
                "evidence": [
                    {"id": c["id"], "source": c["source"].get("chunk_id") or c["title"]}
                    for c in report["citations"]
                ],
                "stop_reason": stopped,
            },
        )
    telemetry.AGENT_SECONDS.observe(time.perf_counter() - started)
    telemetry.AGENT_RUNS.labels("stopped" if stopped else "completed").inc()
    telemetry.LLM_TOKENS.labels("in").inc(state["usage"]["tokens_in"])
    telemetry.LLM_TOKENS.labels("out").inc(state["usage"]["tokens_out"])


def give_up(kind: str, target: uuid.UUID, error: str) -> None:
    """A job failed for good. The case still goes to a person."""
    with session() as db:
        if kind == "vision":
            inspection = db.get_one(Inspection, target)
            inspection.status = "failed"
            inspection.error = "The image could not be analysed. Inspect the part by hand."
        else:
            run = db.get_one(AgentRun, target)
            run.status = "failed"
            run.error = "The investigation failed. Review the case without a draft."
            run.finished_at = now()
            inspection = db.get_one(Inspection, run.inspection_id)
            inspection.status = "awaiting_review"
        audit.record(db, "system", f"{kind}.failed", inspection.id, {"error": error[:300]})


# Review ----------------------------------------------------------------------------------------


class ReviewInput(BaseModel):
    final_action: Action
    reason: str = ""
    edited_finding: str | None = None


def submit_review(db: Session, inspection_id: uuid.UUID, user: str, given: ReviewInput) -> Review:
    inspection = db.get(Inspection, inspection_id, with_for_update=True)
    if inspection is None:
        raise WorkflowError("This case does not exist.")
    if inspection.status not in ("awaiting_review", "failed"):
        raise WorkflowError("This case is not waiting for a review.")
    run = latest_run(db, inspection_id)
    report = run.report if run and run.status == "done" and run.mode != "external" else None
    suggested = suggested_action(inspection, report)
    reason = given.reason.strip()
    edited = bool(
        report
        and given.edited_finding
        and given.edited_finding.strip() != report["finding"]["text"]
    )
    if suggested is None:
        decision = "decided"  # the system proposed nothing, so there is nothing to override
    elif given.final_action != suggested:
        decision = "overridden"
    else:
        decision = "edited" if edited else "approved"
    if decision in ("overridden", "decided") and len(reason) < 10:
        raise WorkflowError("Give a reason of at least 10 characters for this decision.")
    final = dict(report) if report else None
    if final and edited and given.edited_finding:
        final["finding"] = {**final["finding"], "text": given.edited_finding.strip()[:2000]}
    review = Review(
        inspection_id=inspection_id,
        run_id=run.id if run and report else None,
        reviewer=user,
        decision=decision,
        suggested_action=suggested,
        final_action=given.final_action,
        reason=reason[:2000],
        final_report=final,
    )
    db.add(review)
    inspection.status = "reviewed"
    db.flush()
    audit.record(
        db,
        user,
        f"review.{decision}",
        inspection_id,
        {
            "suggested_action": suggested,
            "final_action": given.final_action,
            "reason": review.reason,
            "report_edited": edited,
            "model_version": inspection.model_version,
            "prompt_version": run.prompt_version if run else None,
            "run_id": str(run.id) if run else None,
        },
    )
    return review


def latest_run(db: Session, inspection_id: uuid.UUID) -> AgentRun | None:
    return db.scalar(
        select(AgentRun)
        .where(AgentRun.inspection_id == inspection_id, AgentRun.mode != "external")
        .order_by(AgentRun.created_at.desc())
        .limit(1)
    )


def suggested_action(inspection: Inspection, report: dict[str, Any] | None) -> str | None:
    """What the system proposes. It has no opinion when it could not analyse the part."""
    if report:
        return str(report["recommended_action"])
    return "accept" if inspection.route == Route.CLEAR_PASS else None


def models_present(models_dir: Path) -> bool:
    return (models_dir / "release.json").exists()
