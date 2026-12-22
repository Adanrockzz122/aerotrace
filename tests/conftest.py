import os
from collections.abc import Iterator

import numpy as np
import psycopg
import pytest

ADMIN_URL = os.environ.get(
    "AEROTRACE_TEST_DATABASE_URL", "postgresql://aerotrace:aerotrace@localhost:55432/aerotrace"
)
TEST_DB = "aerotrace_test"
TEST_URL = ADMIN_URL.rsplit("/", 1)[0] + "/" + TEST_DB
# Set before anything reads the settings: tests never touch the development database or a real .env.
os.environ["AEROTRACE_DATABASE_URL"] = TEST_URL.replace("postgresql://", "postgresql+psycopg://")
os.environ["AEROTRACE_DEMO_PASSWORD"] = "test-password"
os.environ["AEROTRACE_SECRET_KEY"] = "k" * 48
os.environ["AEROTRACE_METRICS_TOKEN"] = "metrics-token"


@pytest.fixture(scope="session")
def database() -> Iterator[None]:
    """A fresh database with the demo parts, cases and users, and three short passages."""
    try:
        admin = psycopg.connect(ADMIN_URL, autocommit=True, connect_timeout=2)
    except psycopg.OperationalError:
        if os.environ.get("CI"):
            raise
        pytest.skip("PostgreSQL is not running: docker compose up -d db")
    with admin:
        admin.execute(f"drop database if exists {TEST_DB} with (force)")
        admin.execute(f"create database {TEST_DB}")
    from aerotrace.db import Chunk, Document, get_engine, migrate, session
    from aerotrace.seed import seed_parts_and_cases, seed_users

    migrate()
    with session() as db:
        seed_parts_and_cases(db)
        seed_users(db, "test-password")
        db.add(Document(id="DOC", title="Test handbook", edition="1", url="https://example.com"))
        db.flush()
        for number, text in enumerate(
            (
                "Overtorque can cause failure of a bolt or nut from overstressing the threads.",
                "Cadmium plating protects against corrosion in salty air.",
                "Tail wheels need a visual inspection after a hard landing.",
            )
        ):
            vector = np.zeros(384)
            vector[number] = 1.0
            db.add(
                Chunk(
                    id=f"doc:{number:05d}",
                    document_id="DOC",
                    section=f"Chapter 1 > Topic {number}",
                    page_start=1,
                    page_end=1,
                    text=text,
                    embedding=vector,
                )
            )
    yield
    get_engine().dispose()
