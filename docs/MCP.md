# Using the AeroTrace tools from another program

AeroTrace offers its evidence tools through the Model Context Protocol (MCP), an open standard for
connecting language model programs to tools. The built-in agent uses the same server.

| Tool | Input | Returns |
|---|---|---|
| `get_finding` | inspection id | route, score, p-value, regions, suggested defect type |
| `search_standards` | query, limit (1 to 8) | passages with document, section and page |
| `find_similar_cases` | category, defect type, area, limit (1 to 5) | synthetic past cases, closest area first |
| `get_part_info` | part number | material, description, acceptance rules on file |
| `compare_regions` | inspection id | measured regions compared with the rules |
| `draft_report` | inspection id, draft | saves a draft for a person to review |

No tool can approve, close or change a case. A draft sent from outside is stored with the mode
`external` and never replaces the draft or the suggestion that the reviewer sees.

## Connect a client

Start the database, run `uv run aerotrace setup` once, then add this to the configuration of any MCP
client that can start local servers. Use the full path to your copy of the repository.

```json
{
  "mcpServers": {
    "aerotrace": {
      "command": "uv",
      "args": ["run", "--directory", "C:/path/to/aerotrace", "aerotrace", "mcp"]
    }
  }
}
```

The server talks over standard input and output, so it opens no network port. It has the same
database access as the application: only connect clients that you trust.

## Try it without a client

```bash
uv run python examples/mcp_client.py
```

This starts the server as a separate process, lists its tools and calls three of them. The test
`tests/test_mcp.py::test_external_client_over_stdio` does the same on every run.
