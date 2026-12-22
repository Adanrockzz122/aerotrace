from fastapi.testclient import TestClient

from aerotrace.api.app import create_app


def test_live_endpoint_reports_ok() -> None:
    response = TestClient(create_app()).get("/api/health/live")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
