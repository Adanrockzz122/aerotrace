"""A small external MCP client: starts the AeroTrace tool server and calls three tools."""

import asyncio
import json

from mcp import Client, StdioServerParameters
from mcp.client.stdio import stdio_client


async def main() -> None:
    server = StdioServerParameters(command="aerotrace", args=["mcp"])
    async with Client(stdio_client(server)) as client:
        for tool in (await client.list_tools()).tools:
            print(f"{tool.name}: {tool.description}")
        for name, arguments in (
            ("get_part_info", {"part_number": "MN-1042"}),
            ("find_similar_cases", {"category": "screw", "defect_type": "thread_side"}),
            ("search_standards", {"query": "reuse of nylon self-locking nuts", "limit": 1}),
        ):
            result = await client.call_tool(name, arguments)
            print(f"\n{name}:\n{json.dumps(result.structured_content, indent=1)[:900]}")


asyncio.run(main())
