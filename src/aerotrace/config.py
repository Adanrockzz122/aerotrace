"""Settings, read from environment variables or a local .env file."""

from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="AEROTRACE_", env_file=".env", extra="ignore")

    env: str = "development"
    database_url: str = "postgresql+psycopg://aerotrace:aerotrace@localhost:55432/aerotrace"
    # Empty means: generate a random key at start-up (sessions end on restart).
    secret_key: SecretStr = SecretStr("")
    # Password given to the three demo users by `aerotrace seed`.
    demo_password: SecretStr = SecretStr("")

    data_dir: Path = ROOT / "data"
    models_dir: Path = ROOT / "models"
    reports_dir: Path = ROOT / "reports"
    frontend_dir: Path = ROOT / "frontend" / "dist"

    ollama_url: str = "http://localhost:11434"
    llm_model: str = "qwen3.5:4b"
    # live: call Ollama. recorded: replay stored runs, labelled in the UI.
    llm_mode: str = "live"

    max_upload_mb: int = 10
    agent_timeout_s: float = 180.0
    session_hours: int = 8

    @property
    def cookie_secure(self) -> bool:
        return self.env == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
