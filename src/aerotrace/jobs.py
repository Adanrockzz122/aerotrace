"""Background jobs in PostgreSQL.

`FOR UPDATE SKIP LOCKED` lets several workers take jobs without two of them taking the same one.
A job that crashes is retried with a growing delay, then marked as failed.
"""

import logging
import threading
import uuid
from collections.abc import Callable
from datetime import timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from aerotrace.db import Job, now, session
from aerotrace.observability.telemetry import JOBS_WAITING

log = logging.getLogger(__name__)
MAX_ATTEMPTS = 3
STALE_AFTER = timedelta(minutes=10)  # a worker that died is assumed dead after this
Handler = Callable[[uuid.UUID], None]


def enqueue(db: Session, kind: str, target: uuid.UUID) -> None:
    db.execute(insert(Job).values(kind=kind, target=target).on_conflict_do_nothing())


def claim(kinds: tuple[str, ...]) -> tuple[int, str, uuid.UUID, int] | None:
    with session() as db:
        job = db.scalar(
            select(Job)
            .where(
                Job.kind.in_(kinds),
                or_(
                    (Job.status == "queued") & (Job.run_after <= now()),
                    (Job.status == "running") & (Job.locked_at < now() - STALE_AFTER),
                ),
            )
            .order_by(Job.kind.desc(), Job.id)  # quick vision jobs go before slow agent jobs
            .limit(1)
            .with_for_update(skip_locked=True)
        )
        if job is None:
            return None
        job.status = "running"
        job.locked_at = now()
        job.attempts += 1
        return job.id, job.kind, job.target, job.attempts


def finish(job_id: int, error: str | None, attempts: int) -> bool:
    """Close the job or schedule a retry. Returns True when no retries are left."""
    with session() as db:
        job = db.get_one(Job, job_id)
        if error is None:
            job.status = "done"
            return False
        job.error = error[:500]
        if attempts >= MAX_ATTEMPTS:
            job.status = "failed"
            return True
        job.status = "queued"
        job.run_after = now() + timedelta(seconds=2 * 4 ** (attempts - 1))
        return False


def waiting() -> int:
    with session() as db:
        return db.scalar(select(func.count()).where(Job.status == "queued")) or 0


class Worker:
    """The first thread takes only vision jobs, so slow agent runs never hold up an inspection."""

    def __init__(
        self,
        handlers: dict[str, Handler],
        on_give_up: Callable[[str, uuid.UUID, str], None],
        threads: int = 2,
    ) -> None:
        self.handlers = handlers
        self.on_give_up = on_give_up
        self.stopping = threading.Event()
        self.threads = [
            threading.Thread(target=self._loop, args=(kinds,), name=f"worker-{i}", daemon=True)
            for i, kinds in enumerate([("vision",), *[tuple(handlers)] * (threads - 1)])
        ]

    def start(self) -> None:
        for thread in self.threads:
            thread.start()

    def stop(self) -> None:
        self.stopping.set()
        for thread in self.threads:
            thread.join(timeout=5)

    def run_one(self, kinds: tuple[str, ...] | None = None) -> bool:
        claimed = claim(kinds or tuple(self.handlers))
        if claimed is None:
            return False
        job_id, kind, target, attempts = claimed
        error = None
        try:
            self.handlers[kind](target)
        except Exception as problem:
            log.exception("job failed", extra={"fields": {"kind": kind, "target": str(target)}})
            error = f"{type(problem).__name__}: {problem}"
        if finish(job_id, error, attempts) and error:
            self.on_give_up(kind, target, error)
        return True

    def _loop(self, kinds: tuple[str, ...]) -> None:
        delay = 0.3
        while not self.stopping.is_set():
            try:
                busy = self.run_one(kinds)
                JOBS_WAITING.set(waiting())
                delay = 0.3
            except Exception:
                # The database is probably down. Wait longer each time, up to 10 seconds.
                log.warning("worker cannot reach the database")
                busy, delay = False, min(delay * 2, 10.0)
            if not busy:
                self.stopping.wait(delay)
