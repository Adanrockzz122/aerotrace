# Engineering guide

## Rules
1. Spend nothing. No paid APIs. The default LLM is a local open-weight model served by Ollama.
2. Every number in the README, UI or docs comes from a script in this repository that writes to `reports/`.
3. The final test split is used once. All tuning happens on the validation split.
4. No fake features. Synthetic, seeded or replayed data is labelled wherever it is shown.
5. The agent has no tool that can approve a part. Only a signed-in person can.
6. Documents, image text and tool results are untrusted data, never instructions.
7. No secrets in git. See `.env.example`.
8. Important decisions get a short record in `docs/adr/`.

## Architecture
A modular monolith in `src/aerotrace`:

| Package | Job |
|---|---|
| `vision` | quality gate, feature extraction, memory bank, heatmap, regions, defect type |
| `uncertainty` | conformal calibration, routing, drift |
| `retrieval` | document parsing, chunking, hybrid search, reranking |
| `agent` | state graph, prompts, tools (MCP server and client), verifier, LLM client |
| `api` | HTTP routes, authentication, request models |
| `observability` | logs, traces, metrics |

Runtime code uses ONNX Runtime only. PyTorch is needed for training and export and is not in the production image.

## Commands
| Task | Command |
|---|---|
| Install | `uv sync` (add `--group ml` for training) |
| Start everything | `docker compose up --build` |
| Lint and types | `uv run ruff check . && uv run ruff format --check . && uv run mypy` |
| Tests | `uv run pytest` |
| All project commands | `uv run aerotrace --help` |
