"""Database connection and tables."""

import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from functools import lru_cache
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    Computed,
    DateTime,
    Engine,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    create_engine,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from aerotrace.config import get_settings

EMBEDDING_DIMS = 384  # both the image and the text embedding model use 384 numbers


def now() -> datetime:
    return datetime.now(UTC)


class Base(DeclarativeBase):
    type_annotation_map = {  # noqa: RUF012
        dict[str, Any]: JSONB,
        list[Any]: JSONB,
        datetime: DateTime(timezone=True),
    }


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True)
    password_hash: Mapped[str] = mapped_column(Text)
    role: Mapped[str] = mapped_column(String(16))  # inspector, manager, engineer
    created_at: Mapped[datetime] = mapped_column(default=now)


class Part(Base):
    __tablename__ = "parts"
    part_number: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(32), index=True)
    material: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text)
    limits: Mapped[list[Any]] = mapped_column(default=list)  # see agent.schemas.PartLimit
    synthetic: Mapped[bool] = mapped_column(default=True)


class Inspection(Base):
    __tablename__ = "inspections"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    part_number: Mapped[str] = mapped_column(ForeignKey("parts.part_number"))
    category: Mapped[str] = mapped_column(String(32), index=True)
    # clear_pass, needs_investigation or unusable_image, once the vision step has run
    route: Mapped[str | None] = mapped_column(String(24), index=True)
    # queued, processing, investigating, awaiting_review, reviewed, failed
    status: Mapped[str] = mapped_column(String(24), index=True, default="queued")
    image_sha256: Mapped[str] = mapped_column(String(64))
    image_name: Mapped[str] = mapped_column(Text)
    source: Mapped[str] = mapped_column(String(16))  # upload or sample
    finding: Mapped[dict[str, Any] | None]
    model_version: Mapped[str | None] = mapped_column(String(32))
    embedding: Mapped[list[float] | None] = mapped_column(Vector(EMBEDDING_DIMS))
    error: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(default=now, index=True)


class AgentRun(Base):
    __tablename__ = "agent_runs"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    inspection_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("inspections.id"), index=True)
    status: Mapped[str] = mapped_column(
        String(16), default="queued"
    )  # queued, running, done, failed
    mode: Mapped[str] = mapped_column(String(16))  # live or recorded
    model: Mapped[str] = mapped_column(String(64))
    prompt_version: Mapped[str] = mapped_column(String(32))
    report: Mapped[dict[str, Any] | None]
    verification: Mapped[dict[str, Any] | None]
    usage: Mapped[dict[str, Any] | None]
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(default=now)
    finished_at: Mapped[datetime | None]


class AgentEvent(Base):
    __tablename__ = "agent_events"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    run_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("agent_runs.id"), index=True)
    step: Mapped[str] = mapped_column(String(32))
    summary: Mapped[str] = mapped_column(Text)
    detail: Mapped[dict[str, Any]] = mapped_column(default=dict)
    created_at: Mapped[datetime] = mapped_column(default=now)


class Review(Base):
    __tablename__ = "reviews"
    id: Mapped[int] = mapped_column(primary_key=True)
    inspection_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("inspections.id"), unique=True)
    run_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("agent_runs.id"))
    reviewer: Mapped[str] = mapped_column(String(64))
    decision: Mapped[str] = mapped_column(String(16))  # approved, edited, overridden, decided
    suggested_action: Mapped[str | None] = mapped_column(String(16))
    final_action: Mapped[str] = mapped_column(String(16))  # accept, rework, reject, escalate
    reason: Mapped[str] = mapped_column(Text, default="")
    final_report: Mapped[dict[str, Any] | None]
    created_at: Mapped[datetime] = mapped_column(default=now)


class Document(Base):
    __tablename__ = "documents"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    title: Mapped[str] = mapped_column(Text)
    edition: Mapped[str] = mapped_column(Text)
    url: Mapped[str] = mapped_column(Text)


class Chunk(Base):
    __tablename__ = "chunks"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    document_id: Mapped[str] = mapped_column(ForeignKey("documents.id"), index=True)
    section: Mapped[str] = mapped_column(Text)
    page_start: Mapped[int]
    page_end: Mapped[int]
    text: Mapped[str] = mapped_column(Text)
    embedding: Mapped[list[float]] = mapped_column(Vector(EMBEDDING_DIMS))
    search: Mapped[Any] = mapped_column(
        TSVECTOR,
        Computed(
            "setweight(to_tsvector('english', section), 'A') || to_tsvector('english', text)",
            persisted=True,
        ),
    )
    __table_args__ = (Index("ix_chunks_search", "search", postgresql_using="gin"),)


class PastCase(Base):
    __tablename__ = "past_cases"
    case_number: Mapped[str] = mapped_column(String(32), primary_key=True)
    category: Mapped[str] = mapped_column(String(32), index=True)
    defect_type: Mapped[str] = mapped_column(String(32), index=True)
    summary: Mapped[str] = mapped_column(Text)
    cause: Mapped[str] = mapped_column(Text)
    action: Mapped[str] = mapped_column(String(16))
    area_percent: Mapped[float]
    closed_on: Mapped[str] = mapped_column(String(10))
    synthetic: Mapped[bool] = mapped_column(default=True)


class Job(Base):
    __tablename__ = "jobs"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    kind: Mapped[str] = mapped_column(String(16))  # vision or agent
    target: Mapped[uuid.UUID]
    status: Mapped[str] = mapped_column(String(16), default="queued")
    attempts: Mapped[int] = mapped_column(default=0)
    run_after: Mapped[datetime] = mapped_column(default=now)
    locked_at: Mapped[datetime | None]
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(default=now)
    __table_args__ = (
        UniqueConstraint("kind", "target"),
        Index("ix_jobs_ready", "status", "run_after"),
    )


class AuditEntry(Base):
    """Append-only. A database trigger refuses updates and deletes (see the first migration)."""

    __tablename__ = "audit_log"
    seq: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    at: Mapped[datetime]
    actor: Mapped[str] = mapped_column(String(64))
    event: Mapped[str] = mapped_column(String(48))
    inspection_id: Mapped[uuid.UUID | None] = mapped_column(index=True)
    payload: Mapped[dict[str, Any]]
    previous_hash: Mapped[str] = mapped_column(String(64))
    hash: Mapped[str] = mapped_column(String(64))


class Span(Base):
    """Finished OpenTelemetry spans, kept so the app can show its own traces."""

    __tablename__ = "spans"
    span_id: Mapped[str] = mapped_column(String(16), primary_key=True)
    trace_id: Mapped[str] = mapped_column(String(32), index=True)
    parent_id: Mapped[str | None] = mapped_column(String(16))
    name: Mapped[str] = mapped_column(Text, index=True)
    started_at: Mapped[datetime] = mapped_column(index=True)
    duration_ms: Mapped[float]
    ok: Mapped[bool]
    attributes: Mapped[dict[str, Any]]


@lru_cache
def get_engine() -> Engine:
    return create_engine(
        get_settings().database_url,
        pool_pre_ping=True,
        pool_size=8,
        max_overflow=8,
        pool_timeout=5,
        connect_args={"connect_timeout": 3},
    )


@contextmanager
def session() -> Iterator[Session]:
    """One transaction: commits on success, rolls back on error."""
    with sessionmaker(get_engine(), expire_on_commit=False).begin() as active:
        yield active


def migrate() -> None:
    from alembic import command
    from alembic.config import Config

    config = Config()
    config.set_main_option("script_location", "aerotrace:migrations")
    command.upgrade(config, "head")


def ping() -> None:
    with get_engine().connect() as connection:
        connection.execute(text("select 1"))
