"""Call MCP tools with a time limit and one retry."""

import asyncio
import json
import time
from typing import Any, Protocol

from mcp import Client

from aerotrace.agent.mcp_server import server


class ToolFailure(Exception):
    pass


class Toolbox(Protocol):
    def call(self, tool: str, arguments: dict[str, Any], timeout: float) -> Any: ...


class McpToolbox:
    """Uses the real MCP protocol over an in-memory connection to our own server."""

    def call(self, tool: str, arguments: dict[str, Any], timeout: float) -> Any:
        async def run() -> Any:
            async with Client(server) as client:
                return await client.call_tool(tool, arguments)

        try:
            result = asyncio.run(asyncio.wait_for(run(), timeout))
        except TimeoutError as error:
            raise ToolFailure(f"{tool} took longer than {timeout:.0f} s") from error
        except Exception as error:
            raise ToolFailure(f"{tool} failed: {type(error).__name__}") from error
        if result.is_error:
            raise ToolFailure(f"{tool} refused: {_first_text(result)}")
        content = result.structured_content
        if content is None:
            return json.loads(_first_text(result))
        # Results that are not objects are wrapped by the SDK as {"result": ...}.
        return content["result"] if set(content) == {"result"} else content


def _first_text(result: Any) -> str:
    return next((c.text for c in result.content if hasattr(c, "text")), "no detail")


def call_with_retry(
    toolbox: Toolbox, tool: str, arguments: dict[str, Any], timeout: float, attempts: int = 2
) -> Any:
    for attempt in range(1, attempts + 1):
        try:
            return toolbox.call(tool, arguments, timeout)
        except ToolFailure as error:
            if attempt == attempts or "refused" in str(error):
                raise
            time.sleep(0.2 * attempt)
    raise AssertionError("unreachable")
