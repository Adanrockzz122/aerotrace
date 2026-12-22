# Progress

## Machine
Windows 11, i5-12450HX (8 cores), 16 GB RAM, RTX 3050 6 GB, Docker Desktop. No Colab step needed so far.

## Phases
- [x] 0 Setup
- [x] 1 Vision
- [x] 2 Knowing when it is unsure
- [x] 3 Retrieval
- [x] 4 Agent and MCP
- [ ] 5 Evaluation
- [x] 6 Product and interface
- [ ] 7 Reliability and security
- [ ] 8 Demo and deployment
- [ ] 9 Portfolio package
- [ ] Final check

## Decisions
- ADR 1: modular monolith, PostgreSQL for everything stateful, ONNX Runtime for serving.
- Splits: fit / calib / support / val / test, written with hashes to `evals/manifests/mvtec_splits.csv`. The test split is protected by a ledger.
- VisA is used only as an unrelated domain for the drift test, so only the first 402 MB of the archive is downloaded.

- The detector, prompts and safety rules are frozen for the final evaluations. Vision release: `bdda8141fe0d`.

## Status
- Final vision test: scored once on 23 December 2026. Nuts match the public library, screws are clearly worse than on validation. Reported as it is, see docs/LIMITS.md.
- Interface: all browser tests pass on laptop, phone and dark mode, and every page was looked at.

## Next step, in this order
Run heavy jobs one at a time: the laptop loses charge under full load even when plugged in.
1. `uv run aerotrace eval-agent` (several hours, saves every 10 cases and reuses saved replies).
2. Write `evals/configs/gate.json` from the result, commit `tests/test_reports.py`, add the gate step to CI.
3. `samples --record`, `load-test`, container test, `tables`, resume notes, final check.
