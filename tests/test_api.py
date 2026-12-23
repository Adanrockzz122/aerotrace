"""The application through its HTTP interface, with a real database and a stand-in detector."""

import time
import uuid
from collections.abc import Iterator
from io import BytesIO
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError

from aerotrace import audit, services
from aerotrace.api import app as app_module
from aerotrace.api import routes
from aerotrace.db import AuditEntry, Inspection, Job, session
from aerotrace.jobs import Worker, enqueue
from aerotrace.vision.detector import Finding, Result
from tests.helpers import FINDING, LLM_DOWN, FakeLlm, draft, plan

pytestmark = pytest.mark.db


class FakeDetector:
    """Dark photos count as defective, bright ones as good."""

    version = "test"
    categories = {  # noqa: RUF012
        name: type("M", (), {"config": type("C", (), {"pixel_threshold": 0.5})()})()
        for name in ("metal_nut", "screw")
    }

    def inspect(self, image: np.ndarray, category: str) -> Result:
        bad = image.mean() < 100
        region = {"id": 1, "x": 5, "y": 5, "width": 20, "height": 20, "area_px": 400,
                  "area_percent": 9.5, "length_px": 212.0, "breadth_px": 20.0, "peak_score": 0.9,
                  "centroid_x": 15.0, "centroid_y": 15.0}  # fmt: skip
        found = {**FINDING, "category": category, "regions": [region] if bad else []}
        found.pop("part_number")
        found["quality"] = {"usable": True, "problems": [], "measurements": {}}
        if not bad:
            found.update(route="clear_pass", p_value=0.7, defect_type=None)
        shape = image.shape[:2]
        return Result(
            Finding(**found),
            np.full(shape, 0.3, np.float32),
            np.zeros(shape, bool),
            np.ones(384, np.float32),
        )


class WordOverlapOnly:
    def score(self, claim: str, evidence: str) -> float:
        from aerotrace.agent.verifier import word_overlap

        return word_overlap(claim, evidence)


def photo(level: int, kind: str = "PNG", salt: int = 0) -> bytes:
    pixels = np.full((64, 64, 3), level, np.uint8)
    pixels[0, 0] = salt
    buffer = BytesIO()
    Image.fromarray(pixels).save(buffer, kind)
    return buffer.getvalue()


@pytest.fixture
def client(database: None, monkeypatch: pytest.MonkeyPatch, tmp_path: Any) -> Iterator[TestClient]:
    from aerotrace.config import get_settings

    monkeypatch.setattr(get_settings(), "data_dir", tmp_path)
    monkeypatch.setattr(services, "get_detector", lambda: FakeDetector())
    monkeypatch.setattr(services, "get_entailment", lambda: WordOverlapOnly())
    routes.login_limit.buckets.clear()
    routes.upload_limit.buckets.clear()
    with session() as db:
        db.execute(text("delete from jobs"))
    with TestClient(app_module.create_app(run_worker=False)) as active:
        yield active


def sign_in(client: TestClient, role: str) -> None:
    response = client.post("/api/login", json={"username": role, "password": "test-password"})
    assert response.status_code == 200, response.text


def upload(client: TestClient, content: bytes, part: str = "MN-1042") -> Any:
    return client.post(
        "/api/inspections", data={"part_number": part}, files={"file": ("p.png", content)}
    )


def work(llm: Any = None, monkeypatch: pytest.MonkeyPatch | None = None) -> None:
    if monkeypatch:
        monkeypatch.setattr(services, "make_llm", lambda: llm)
    worker = Worker({"vision": services.run_vision, "agent": services.run_agent}, services.give_up)
    while worker.run_one():
        pass


def test_every_data_route_needs_a_login(client: TestClient) -> None:
    for path in ("/me", "/setup", "/inspections", "/quality", "/audit", "/past-cases", "/traces"):
        assert client.get(f"/api{path}").status_code == 401, path
    assert upload(client, photo(50)).status_code == 401


def test_roles_are_enforced_on_the_server(client: TestClient) -> None:
    sign_in(client, "inspector")
    for path in ("/quality", "/audit", "/audit/check", "/summary", "/traces", "/drift"):
        assert client.get(f"/api{path}").status_code == 403, path
    sign_in(client, "engineer")
    assert client.get("/api/quality").status_code == 200
    response = client.post(
        f"/api/inspections/{uuid.uuid4()}/review", json={"final_action": "accept"}
    )
    assert response.status_code == 403


def test_wrong_password_and_login_limit(client: TestClient) -> None:
    codes = [
        client.post("/api/login", json={"username": "manager", "password": "no"}).status_code
        for _ in range(10)
    ]
    assert codes[0] == 401
    assert codes[-1] == 429


def test_a_forged_session_is_refused(client: TestClient) -> None:
    import jwt

    token = jwt.encode({"sub": "manager", "role": "manager", "exp": time.time() + 99}, "x" * 48)
    client.cookies.set("aerotrace_session", token)
    assert client.get("/api/me").status_code == 401


def test_cross_site_writes_are_refused(client: TestClient) -> None:
    response = client.post("/api/logout", headers={"Origin": "https://evil.example"})
    assert response.status_code == 403


@pytest.mark.parametrize(
    ("content", "code"),
    [
        (b"not an image", 422),
        (b"<svg xmlns='http://www.w3.org/2000/svg'/>", 422),
        (b"\x89PNG\r\n\x1a\n" + b"0" * 100, 422),
        (b"0" * 11_000_000, 413),
    ],
)
def test_bad_uploads(client: TestClient, content: bytes, code: int) -> None:
    sign_in(client, "inspector")
    response = upload(client, content)
    assert response.status_code == code
    assert "detail" in response.json()


def test_unknown_part_and_path_tricks(client: TestClient) -> None:
    sign_in(client, "inspector")
    assert upload(client, photo(50), "NO-PART").status_code == 409
    assert client.get("/api/samples/..%2F..%2F.env").status_code == 404
    assert "AEROTRACE" not in client.get("/..%2f..%2f.env").text


def test_whole_journey_from_photo_to_audited_decision(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    sign_in(client, "inspector")
    case = upload(client, photo(50, salt=1)).json()["id"]
    with session() as db:  # give the real tools a finding and passages without text models
        assert db.scalar(select(Job).where(Job.target == uuid.UUID(case))) is not None
    monkeypatch.setattr("aerotrace.agent.mcp_server.search", lambda *a, **k: [])
    work(FakeLlm(plan(), draft(possible_causes=[])), monkeypatch)
    item = client.get(f"/api/inspections/{case}").json()
    assert item["status"] == "awaiting_review"
    assert item["suggested_action"] == "rework", item["run"]["report"]["escalation_reasons"]
    assert [e["step"] for e in item["run"]["events"]][:2] == ["finding", "plan"]
    assert client.get(f"/api/inspections/{case}/heatmap.png").status_code == 200
    thumb = client.get(f"/api/inspections/{case}/thumb.webp")
    assert thumb.headers["content-type"] == "image/webp"
    outline = client.get(f"/api/inspections/{case}/outline").json()
    assert set(outline) == {"width", "height", "paths"}

    url = f"/api/inspections/{case}/review"
    assert client.post(url, json={"final_action": "accept"}).status_code == 409  # needs a reason
    saved = client.post(
        url, json={"final_action": "accept", "reason": "Polishing mark, not a scratch."}
    )
    assert saved.json()["decision"] == "overridden"
    assert client.post(url, json={"final_action": "accept"}).status_code == 409  # already closed

    sign_in(client, "manager")
    entries = client.get(f"/api/audit?inspection_id={case}").json()["entries"]
    assert [e["event"] for e in reversed(entries)] == [
        "inspection.created",
        "vision.completed",
        "agent.completed",
        "review.overridden",
    ]
    assert entries[0]["payload"]["model_version"] == "test"
    assert client.get("/api/audit/check").json()["valid"] is True


def test_language_model_down_still_gives_a_reviewable_case(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    sign_in(client, "inspector")
    case = upload(client, photo(50, salt=2)).json()["id"]
    work(FakeLlm(LLM_DOWN), monkeypatch)
    item = client.get(f"/api/inspections/{case}").json()
    assert item["status"] == "awaiting_review"
    assert item["finding"]["score"] is not None
    assert item["suggested_action"] == "escalate"


def test_a_crashing_agent_job_is_retried_and_then_handed_to_a_person(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    sign_in(client, "inspector")
    case = upload(client, photo(50, salt=3)).json()["id"]
    monkeypatch.setattr("aerotrace.jobs.timedelta", lambda **_: __import__("datetime").timedelta(0))

    def broken() -> Any:
        raise RuntimeError("bug")

    monkeypatch.setattr(services, "make_llm", broken)
    work()
    item = client.get(f"/api/inspections/{case}").json()
    assert item["run"]["status"] == "failed"
    assert item["status"] == "awaiting_review"
    assert item["suggested_action"] is None


def test_clear_pass_skips_the_agent(client: TestClient) -> None:
    sign_in(client, "inspector")
    case = upload(client, photo(200)).json()["id"]
    work()
    item = client.get(f"/api/inspections/{case}").json()
    assert (item["route"], item["run"], item["suggested_action"]) == ("clear_pass", None, "accept")


def test_audit_log_refuses_changes_and_detects_tampering(client: TestClient) -> None:
    with session() as db:
        audit.record(db, "test", "test.event", None, {"n": 1})
        audit.record(db, "test", "test.event", None, {"n": 2})
    with pytest.raises(DBAPIError), session() as db:
        db.execute(text("update audit_log set actor = 'someone else' where seq = 1"))
    with pytest.raises(DBAPIError), session() as db:
        db.execute(text("delete from audit_log"))
    with session() as db:  # a database administrator could switch the trigger off
        last = db.scalar(select(AuditEntry.seq).order_by(AuditEntry.seq.desc()).limit(1))
        db.execute(text("alter table audit_log disable trigger all"))
        db.execute(text("update audit_log set payload = '{\"n\": 9}' where seq = :s"), {"s": last})
        found = audit.check_chain(db)
        assert (found.valid, found.broken_at) == (False, last)
        db.rollback()


def test_one_job_is_never_taken_twice(client: TestClient) -> None:
    import threading

    done: list[uuid.UUID] = []
    targets = [uuid.uuid4() for _ in range(12)]
    with session() as db:
        for target in targets:
            enqueue(db, "vision", target)
    worker = Worker({"vision": done.append}, lambda *a: None)

    def drain() -> None:
        while worker.run_one():
            pass

    threads = [threading.Thread(target=drain) for _ in range(4)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert sorted(done) == sorted(targets)


def test_health_reports_a_missing_language_model_as_degraded(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, tmp_path: Any
) -> None:
    from aerotrace.config import get_settings

    (tmp_path / "release.json").write_text("{}")
    monkeypatch.setattr(get_settings(), "models_dir", tmp_path)
    monkeypatch.setattr(get_settings(), "ollama_url", "http://127.0.0.1:9")
    response = TestClient(app_module.create_app()).get("/api/health/ready")
    assert response.status_code == 200
    assert response.json()["status"] == "degraded"


def test_metrics_need_a_token(client: TestClient) -> None:
    assert client.get("/metrics").status_code == 401
    good = client.get("/metrics", headers={"Authorization": "Bearer metrics-token"})
    assert "aerotrace_http_requests_total" in good.text


def test_database_down_gives_a_clear_answer(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from sqlalchemy import create_engine

    from aerotrace import db as db_module

    dead = create_engine(
        "postgresql+psycopg://x:y@127.0.0.1:9/z", connect_args={"connect_timeout": 1}
    )
    sign_in(client, "inspector")
    monkeypatch.setattr(db_module, "get_engine", lambda: dead)
    response = client.get("/api/setup")
    assert response.status_code == 503
    assert "database" in response.json()["detail"]
    assert client.get("/api/health/ready").status_code == 503
    assert client.get("/api/health/live").status_code == 200


def test_edited_report_is_kept_beside_the_original(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    sign_in(client, "inspector")
    case = upload(client, photo(50, salt=4)).json()["id"]
    monkeypatch.setattr("aerotrace.agent.mcp_server.search", lambda *a, **k: [])
    work(FakeLlm(plan(), draft(possible_causes=[])), monkeypatch)
    given = {"final_action": "rework", "edited_finding": "Scratch confirmed under magnification."}
    assert client.post(f"/api/inspections/{case}/review", json=given).json()["decision"] == "edited"
    item = client.get(f"/api/inspections/{case}").json()
    assert item["review"]["final_report"]["finding"]["text"].startswith("Scratch confirmed")
    assert not item["run"]["report"]["finding"]["text"].startswith("Scratch confirmed")
    with session() as db:
        assert db.get_one(Inspection, uuid.UUID(case)).status == "reviewed"
