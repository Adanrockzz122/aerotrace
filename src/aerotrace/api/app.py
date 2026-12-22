"""FastAPI application."""

from fastapi import FastAPI

from aerotrace import __version__


def create_app() -> FastAPI:
    app = FastAPI(title="AeroTrace", version=__version__)

    @app.get("/api/health/live")
    def live() -> dict[str, str]:
        return {"status": "ok", "version": __version__}

    return app
