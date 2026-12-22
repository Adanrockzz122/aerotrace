"""Structured logs, traces and metrics.

Traces use OpenTelemetry. Finished spans go to our own database, so the app can show them without
running a separate tracing service. Metrics are exposed in Prometheus format.
"""

import json
import logging
import sys
import threading
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from datetime import UTC, datetime
from typing import Any

from opentelemetry import trace
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import ReadableSpan, TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor, SpanExporter, SpanExportResult
from opentelemetry.trace import StatusCode
from prometheus_client import Counter, Gauge, Histogram

REQUESTS = Counter("aerotrace_http_requests_total", "HTTP requests", ["method", "path", "status"])
REQUEST_SECONDS = Histogram("aerotrace_http_request_seconds", "HTTP request time", ["path"])
INSPECTIONS = Counter("aerotrace_inspections_total", "Finished inspections", ["category", "route"])
VISION_SECONDS = Histogram("aerotrace_vision_seconds", "Vision step time")
AGENT_RUNS = Counter("aerotrace_agent_runs_total", "Agent runs", ["outcome"])
AGENT_SECONDS = Histogram(
    "aerotrace_agent_seconds", "Agent run time", buckets=(5, 10, 20, 30, 45, 60, 90, 120, 180)
)
LLM_TOKENS = Counter("aerotrace_llm_tokens_total", "Language model tokens", ["direction"])
JOBS_WAITING = Gauge("aerotrace_jobs_waiting", "Jobs waiting in the queue")

tracer = trace.get_tracer("aerotrace")


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        context = trace.get_current_span().get_span_context()
        entry: dict[str, Any] = {
            "at": datetime.now(UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if context.is_valid:
            entry["trace_id"] = f"{context.trace_id:032x}"
        entry.update(getattr(record, "fields", {}))
        if record.exc_info:
            entry["exception"] = self.formatException(record.exc_info)
        return json.dumps(entry, default=str)


class DatabaseSpanExporter(SpanExporter):
    """Best effort: losing traces must never break an inspection."""

    def export(self, spans: Sequence[ReadableSpan]) -> SpanExportResult:
        from sqlalchemy.dialects.postgresql import insert

        from aerotrace.db import Span, session

        rows = []
        for span in spans:
            if span.context is None or span.start_time is None or span.end_time is None:
                continue
            rows.append(
                {
                    "span_id": f"{span.context.span_id:016x}",
                    "trace_id": f"{span.context.trace_id:032x}",
                    "parent_id": f"{span.parent.span_id:016x}" if span.parent else None,
                    "name": span.name,
                    "started_at": datetime.fromtimestamp(span.start_time / 1e9, UTC),
                    "duration_ms": round((span.end_time - span.start_time) / 1e6, 2),
                    "ok": span.status.status_code is not StatusCode.ERROR,
                    "attributes": json.loads(json.dumps(dict(span.attributes or {}), default=str)),
                }
            )
        try:
            with session() as db:
                db.execute(insert(Span).values(rows).on_conflict_do_nothing())
        except Exception:
            return SpanExportResult.FAILURE
        return SpanExportResult.SUCCESS


_ready = threading.Lock()
_provider: TracerProvider | None = None


def setup(store_spans: bool = True) -> None:
    """Call once per process. Later calls do nothing."""
    global _provider
    with _ready:
        if _provider is not None:
            return
        handler = logging.StreamHandler(sys.stderr)
        handler.setFormatter(JsonFormatter())
        logging.basicConfig(level=logging.INFO, handlers=[handler], force=True)
        for noisy in ("httpx", "mcp", "uvicorn.access", "opentelemetry"):
            logging.getLogger(noisy).setLevel(logging.WARNING)
        _provider = TracerProvider(resource=Resource.create({"service.name": "aerotrace"}))
        if store_spans:
            _provider.add_span_processor(
                BatchSpanProcessor(DatabaseSpanExporter(), schedule_delay_millis=1000)
            )
        trace.set_tracer_provider(_provider)


@contextmanager
def span(name: str, **attributes: Any) -> Iterator[trace.Span]:
    with tracer.start_as_current_span(name) as active:
        for key, value in attributes.items():
            if value is not None:
                active.set_attribute(key, value)
        yield active


__all__ = ["setup", "span"]
