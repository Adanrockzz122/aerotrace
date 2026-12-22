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

## Next step
Finish tuning, then build and export the vision release.
