"""The MCP server from the outside: in memory, and as a separate process like a desktop client."""

import asyncio
import os
import sys
import uuid
from typing import Any

import pytest
from mcp import Client, StdioServerParameters
from mcp.client.stdio import stdio_client

from aerotrace.agent.mcp_server import server
from aerotrace.agent.toolbox import McpToolbox, ToolFailure
from aerotrace.db import AgentRun, Inspection, session
from tests.helpers import FINDING, draft

pytestmark = pytest.mark.db
NAMES = {
    "get_finding",
    "search_standards",
    "find_similar_cases",
    "get_part_info",
    "compare_regions",
    "draft_report",
}


@pytest.fixture
def case(database: None) -> str:
    with session() as db:
        row = Inspection(
            part_number="MN-1042", category="metal_nut", image_sha256="0" * 64, image_name="x",
            source="upload", created_by="test", status="awaiting_review", finding=FINDING,
        )  # fmt: skip
        db.add(row)
        db.flush()
        return str(row.id)


def test_tools_return_typed_data(case: str) -> None:
    box = McpToolbox()
    assert box.call("get_finding", {"inspection_id": case}, 10)["score"] == 0.71
    assert len(box.call("get_part_info", {"part_number": "MN-1042"}, 10)["limits"]) == 4
    compared = box.call("compare_regions", {"inspection_id": case}, 10)["limit_comparisons"]
    assert [c["rule_action"] for c in compared] == ["rework"]
    wanted = {"category": "metal_nut", "defect_type": "scratch", "area_percent": 2.5}
    cases = box.call("find_similar_cases", wanted, 10)
    assert len(cases) == 3
    assert all(c["synthetic"] for c in cases)


def test_bad_arguments_are_refused(case: str) -> None:
    box = McpToolbox()
    for tool, arguments in (
        ("get_finding", {"inspection_id": "not-an-id"}),
        ("get_finding", {"inspection_id": str(uuid.uuid4())}),
        ("get_part_info", {"part_number": "'; drop table parts; --"}),
        ("search_standards", {"query": " "}),
    ):
        with pytest.raises(ToolFailure, match="refused"):
            box.call(tool, arguments, 10)


def test_no_tool_can_approve_and_drafts_do_not_replace_the_agent_report(case: str) -> None:
    async def names() -> set[str]:
        async with Client(server) as client:
            return {t.name for t in (await client.list_tools()).tools}

    assert asyncio.run(names()) == NAMES
    saved = McpToolbox().call("draft_report", {"inspection_id": case, "draft": draft()}, 10)
    assert saved["status"] == "waiting for human review"
    with session() as db:
        assert db.get_one(AgentRun, uuid.UUID(saved["draft_id"])).mode == "external"
        assert db.get_one(Inspection, uuid.UUID(case)).status == "awaiting_review"


def test_external_client_over_stdio(case: str) -> None:
    async def talk() -> tuple[set[str], Any]:
        parameters = StdioServerParameters(
            command=sys.executable, args=["-m", "aerotrace.agent.mcp_server"], env=dict(os.environ)
        )
        async with Client(stdio_client(parameters)) as client:
            tools = await client.list_tools()
            result = await client.call_tool("get_part_info", {"part_number": "SC-0630"})
            return {t.name for t in tools.tools}, result.structured_content

    found, part = asyncio.run(asyncio.wait_for(talk(), 60))
    assert found == NAMES
    assert part["limits"] == []
