"""Append-only, hash-chained history.

Each entry stores the hash of the entry before it. Changing or removing any old entry breaks
every hash that follows, so tampering is visible to anyone who re-computes the chain.
"""

import hashlib
import json
import uuid
from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from aerotrace.db import AuditEntry, now

GENESIS = "0" * 64
_LOCK = 7_401_936  # any fixed number: serialises writers so the chain never forks


def _hash(
    seq: int, at: datetime, actor: str, event: str, inspection: str, payload: Any, previous: str
) -> str:
    content = json.dumps(
        [seq, at.astimezone(UTC).isoformat(), actor, event, inspection, payload, previous],
        sort_keys=True,
        ensure_ascii=False,
        separators=(",", ":"),
    )
    return hashlib.sha256(content.encode()).hexdigest()


def record(
    db: Session, actor: str, event: str, inspection_id: uuid.UUID | None, payload: dict[str, Any]
) -> AuditEntry:
    """Add an entry in the caller's transaction, so the action and its record succeed together."""
    db.execute(text("select pg_advisory_xact_lock(:key)"), {"key": _LOCK})
    last = db.scalar(select(AuditEntry).order_by(AuditEntry.seq.desc()).limit(1))
    seq = last.seq + 1 if last else 1
    previous = last.hash if last else GENESIS
    at = now()
    payload = json.loads(json.dumps(payload, default=str))
    entry = AuditEntry(
        seq=seq,
        at=at,
        actor=actor,
        event=event,
        inspection_id=inspection_id,
        payload=payload,
        previous_hash=previous,
        hash=_hash(seq, at, actor, event, str(inspection_id or ""), payload, previous),
    )
    db.add(entry)
    db.flush()
    return entry


class ChainCheck(BaseModel):
    valid: bool
    entries: int
    broken_at: int | None = None


def check_chain(db: Session) -> ChainCheck:
    previous, count = GENESIS, 0
    for e in db.scalars(select(AuditEntry).order_by(AuditEntry.seq)).yield_per(500):
        count += 1
        expected = _hash(
            e.seq, e.at, e.actor, e.event, str(e.inspection_id or ""), e.payload, previous
        )
        if e.seq != count or e.previous_hash != previous or e.hash != expected:
            return ChainCheck(valid=False, entries=count, broken_at=e.seq)
        previous = e.hash
    return ChainCheck(valid=True, entries=count)
