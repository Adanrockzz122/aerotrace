# Progress

## Machine
Windows 11, i5-12450HX (8 cores), 16 GB RAM, RTX 3050 6 GB, Docker Desktop. No Colab step needed so far.

## Phases
- [x] 0 Setup
- [ ] 1 Vision
- [ ] 2 Knowing when it is unsure
- [ ] 3 Retrieval
- [ ] 4 Agent and MCP
- [ ] 5 Evaluation
- [ ] 6 Product and interface
- [ ] 7 Reliability and security
- [ ] 8 Demo and deployment
- [ ] 9 Portfolio package
- [ ] Final check

## Decisions
- ADR 1: modular monolith, PostgreSQL for everything stateful, ONNX Runtime for serving.
- Splits: fit / calib / support / val / test, written with hashes to `evals/manifests/mvtec_splits.csv`. The test split is protected by a ledger.
- VisA is used only as an unrelated domain for the drift test, so only the first 402 MB of the archive is downloaded.

- The detector, prompts and safety rules are frozen for the final evaluations. Vision release: `bdda8141fe0d`.

## Status on 23 December 2026
- Vision, search, agent, API and interface are built. 68 tests passed on the last full run; tests added since then passed on their own.
- Development runs of the agent: last third 33 of 33 correct. Not a final result.
- The final vision test has **not** been run (no `reports/test_ledger.json`).
- Comparison scores from anomalib are ready in `data/benchmarks/`.
- `reports/drift.json` is from before the light-and-focus test and must be made again.

## Next step, in this order
Run heavy jobs one at a time: the laptop loses charge under full load even when plugged in.
1. `docker compose up -d db`, start Ollama, check that CI on GitHub is green.
2. `uv run aerotrace eval-vision val` (also makes the drift, photo-check and speed reports), then `eval-vision test` once.
3. `uv run aerotrace tune` for the rotation report, if time allows.
4. `uv run aerotrace serve`, then `npx playwright test` in `frontend/` with `AEROTRACE_DEMO_PASSWORD` set. Look at every screenshot in `test-results/screens/`.
5. `uv run aerotrace eval-agent` (about five hours, saves every 10 cases and reuses saved replies). Then write `evals/configs/gate.json`, commit `tests/test_reports.py` and add the gate step to CI.
6. `samples --record`, `load-test`, README and model card, `tables`, container test, case study, resume notes, final check.
