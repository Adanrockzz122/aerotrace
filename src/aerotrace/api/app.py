"""FastAPI application: middleware, error handling, health checks and the built frontend."""

import logging
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Any
from urllib.parse import urlparse

import httpx
from fastapi import FastAPI, Request, Response
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from sqlalchemy.exc import OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeout

from aerotrace import __version__, services
from aerotrace.api.routes import router
from aerotrace.config import get_settings
from aerotrace.db import ping
from aerotrace.jobs import Worker
from aerotrace.observability import telemetry
from aerotrace.storage import BadImage

log = logging.getLogger(__name__)
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy": (
        "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; "
        "frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    ),
}


def create_app(run_worker: bool = True) -> FastAPI:
    settings = get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        telemetry.setup()
        worker = Worker(
            {"vision": services.run_vision, "agent": services.run_agent}, services.give_up
        )
        if run_worker:
            worker.start()
        yield
        if run_worker:
            worker.stop()

    app = FastAPI(
        title="AeroTrace",
        version=__version__,
        lifespan=lifespan,
        docs_url="/api/docs" if settings.env == "development" else None,
        redoc_url=None,
        openapi_url="/api/openapi.json" if settings.env == "development" else None,
    )

    @app.middleware("http")
    async def guard(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        """Reject cross-site writes and oversized bodies, then time the request."""
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            origin = request.headers.get("origin")
            if origin and urlparse(origin).netloc != request.headers.get("host"):
                return JSONResponse({"detail": "Cross-site request refused."}, 403)
            length = request.headers.get("content-length", "0")
            if not length.isdigit() or int(length) > settings.max_upload_mb * 1_000_000 + 100_000:
                return JSONResponse(
                    {"detail": f"The file is larger than {settings.max_upload_mb} MB."}, 413
                )
            if "transfer-encoding" in request.headers:
                return JSONResponse({"detail": "Send a Content-Length header."}, 411)
        started = time.perf_counter()
        is_api = request.url.path.startswith("/api/") and "/health/" not in request.url.path
        if is_api:
            with telemetry.span(f"{request.method} {request.url.path.split('/')[2]}") as active:
                response = await call_next(request)
                active.set_attribute("status", response.status_code)
        else:
            response = await call_next(request)
        route = request.scope.get("route")
        path = getattr(route, "path", "other")
        telemetry.REQUESTS.labels(request.method, path, response.status_code).inc()
        telemetry.REQUEST_SECONDS.labels(path).observe(time.perf_counter() - started)
        for name, value in SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        return response

    @app.exception_handler(services.WorkflowError)
    async def workflow(request: Request, error: services.WorkflowError) -> JSONResponse:
        return JSONResponse({"detail": str(error)}, 409)

    @app.exception_handler(BadImage)
    async def bad_image(request: Request, error: BadImage) -> JSONResponse:
        return JSONResponse({"detail": str(error)}, 422)

    @app.exception_handler(OperationalError)
    @app.exception_handler(PoolTimeout)
    async def database_down(request: Request, error: Exception) -> JSONResponse:
        log.error("database unavailable")
        return JSONResponse(
            {"detail": "The database is not reachable. Nothing was saved. Try again shortly."},
            503,
            {"Retry-After": "5"},
        )

    @app.get("/api/health/live")
    def live() -> dict[str, str]:
        return {"status": "ok", "version": __version__}

    @app.get("/api/health/ready")
    def ready() -> JSONResponse:
        """The app is ready with a database and models. Without the LLM it is only degraded."""
        checks: dict[str, Any] = {"models": services.models_present(settings.models_dir)}
        try:
            ping()
            checks["database"] = True
        except Exception:
            checks["database"] = False
        if settings.llm_mode == "live":
            try:
                tags = httpx.get(f"{settings.ollama_url}/api/tags", timeout=2).json()
                checks["language_model"] = any(
                    m["name"] == settings.llm_model for m in tags["models"]
                )
            except (httpx.HTTPError, ValueError, KeyError):
                checks["language_model"] = False
        else:
            checks["language_model"] = "recorded runs only"
        usable = checks["models"] and checks["database"]
        status = (
            "ready" if usable and checks["language_model"] else "degraded" if usable else "down"
        )
        return JSONResponse({"status": status, "checks": checks}, 200 if usable else 503)

    @app.get("/metrics", include_in_schema=False)
    def metrics(request: Request) -> Response:
        token = settings.metrics_token.get_secret_value()
        if not token or request.headers.get("authorization") != f"Bearer {token}":
            return PlainTextResponse("Set AEROTRACE_METRICS_TOKEN and send it.", 401)
        return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)

    app.include_router(router)

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(path: str) -> Response:
        root = settings.frontend_dir.resolve()
        if path.startswith("api/"):
            return JSONResponse({"detail": "Not found."}, 404)
        file = (root / path).resolve()
        if path and file.is_file() and file.is_relative_to(root):
            cache = (
                "public, max-age=31536000, immutable" if path.startswith("assets/") else "no-cache"
            )
            return FileResponse(file, headers={"Cache-Control": cache})
        # The homepage and the demo are finished pages. Every other address belongs to the app.
        page = root / {"": "index.html", "demo": "demo.html"}.get(path, "app.html")
        if page.exists():
            return FileResponse(page, headers={"Cache-Control": "no-cache"})
        return PlainTextResponse("The frontend is not built. Run: npm run build", 503)

    return app
