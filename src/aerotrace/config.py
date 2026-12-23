"""Settings, read from environment variables or a local .env file."""

import os
from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

# In the container the package is installed elsewhere, so AEROTRACE_HOME names the project folder.
ROOT = Path(os.environ.get("AEROTRACE_HOME") or Path(__file__).resolve().parents[2])


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="AEROTRACE_", env_file=".env", extra="ignore")

    env: str = "development"
    database_url: str = "postgresql+psycopg://aerotrace:aerotrace@localhost:55432/aerotrace"
    # Empty means: generate a random key at start-up (sessions end on restart).
    secret_key: SecretStr = SecretStr("")
    # Password given to the three demo users by `aerotrace setup`.
    demo_password: SecretStr = SecretStr("")

    # Prometheus must send this as a bearer token. Empty: /metrics is closed.
    metrics_token: SecretStr = SecretStr("")

    data_dir: Path = ROOT / "data"
    models_dir: Path = ROOT / "models"
    reports_dir: Path = ROOT / "reports"
    frontend_dir: Path = ROOT / "frontend" / "dist"

    ollama_url: str = "http://localhost:11434"
    llm_model: str = "qwen3.5:4b"
    # live: call Ollama. recorded: replay stored runs, labelled in the UI.
    llm_mode: str = "live"

    # Set only behind one proxy that adds the visitor's address, such as Cloud Run.
    behind_proxy: bool = False

    # Use less memory and somewhat more time per photo. The container turns this on.
    low_memory: bool = False

    max_upload_mb: int = 10
    agent_timeout_s: float = 180.0
    session_hours: int = 8

    @property
    def cookie_secure(self) -> bool:
        return self.env == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
