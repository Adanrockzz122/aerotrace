"""How many people can this server handle? Measures reading pages and analysing photos.

Start the server first, then: uv run aerotrace load-test
"""

import json
import platform
import statistics
import threading
import time
from io import BytesIO
from typing import Any

import httpx
import numpy as np
from PIL import Image

from aerotrace.config import get_settings

READ_PATHS = ("/api/inspections", "/api/past-cases?category=screw", "/api/setup")


def _login(url: str) -> httpx.Client:
    client = httpx.Client(base_url=url, timeout=60)
    password = get_settings().demo_password.get_secret_value()
    client.post("/api/login", json={"username": "manager", "password": password}).raise_for_status()
    return client


def _reads(url: str, cookies: Any, users: int, seconds: float) -> dict[str, Any]:
    times: list[float] = []
    errors = 0
    lock = threading.Lock()
    end = time.perf_counter() + seconds

    def person() -> None:
        nonlocal errors
        with httpx.Client(base_url=url, cookies=cookies, timeout=60) as client:
            turn = 0
            while time.perf_counter() < end:
                started = time.perf_counter()
                try:
                    good = client.get(READ_PATHS[turn % len(READ_PATHS)]).status_code == 200
                except httpx.HTTPError:
                    good = False
                took = (time.perf_counter() - started) * 1000
                turn += 1
                with lock:
                    times.append(took)
                    errors += not good

    threads = [threading.Thread(target=person) for _ in range(users)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    return {
        "users": users,
        "requests_per_second": round(len(times) / seconds, 1),
        "p50_ms": round(statistics.median(times), 1),
        "p95_ms": round(float(np.percentile(times, 95)), 1),
        "errors": errors,
    }


def _uploads(client: httpx.Client, count: int) -> dict[str, Any]:
    """Send good photos all at once and wait until every one has been analysed."""
    from aerotrace.samples import FOLDER

    pixels = np.asarray(Image.open(FOLDER / "nut-good.png"))
    started, cases, refused = time.perf_counter(), {}, 0
    for number in range(count):
        copy = pixels.copy()
        copy[0, 0] = number  # a different file each time, so nothing is reused
        buffer = BytesIO()
        Image.fromarray(copy).save(buffer, "PNG")
        response = client.post(
            "/api/inspections",
            data={"part_number": "MN-1042"},
            files={"file": ("load.png", buffer.getvalue())},
        )
        if response.status_code == 429:
            refused += 1
        else:
            response.raise_for_status()
            cases[response.json()["id"]] = time.perf_counter()
    waits = []
    while cases and time.perf_counter() - started < 300:
        for case, sent in list(cases.items()):
            if client.get(f"/api/inspections/{case}").json()["route"]:
                waits.append(time.perf_counter() - sent)
                del cases[case]
        time.sleep(0.2)
    total = time.perf_counter() - started
    return {
        "sent": count,
        "refused_by_rate_limit": refused,
        "finished": len(waits),
        "photos_per_minute": round(60 * len(waits) / total, 1),
        "wait_s_p50": round(statistics.median(waits), 1) if waits else None,
        "wait_s_max": round(max(waits), 1) if waits else None,
    }


def run(url: str) -> dict[str, Any]:
    client = _login(url)
    steps = [_reads(url, client.cookies, users, 8.0) for users in (1, 5, 20, 50)]
    for step in steps:
        print(step)
    uploads = _uploads(client, 12)
    print(uploads)
    report = {
        "machine": f"{platform.processor()}, server and test on the same laptop",
        "steps": steps,
        "uploads": uploads,
        "note": (
            f"Reading pages for 8 seconds per row. Photos: {uploads['photos_per_minute']} per minute "
            f"on the CPU, {uploads['refused_by_rate_limit']} of {uploads['sent']} sent at once were "
            "refused by the per-user limit."
        ),
    }
    path = get_settings().reports_dir / "load_test.json"
    path.write_text(json.dumps(report, indent=1) + "\n", newline="\n")
    return report
