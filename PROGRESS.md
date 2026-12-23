# Progress

## Machine
Windows 11, i5-12450HX (8 cores), 16 GB RAM, RTX 3050 6 GB, Docker Desktop. No Colab step needed so far.

## Phases
- [x] 0 Setup
- [x] 1 Vision
- [x] 2 Knowing when it is unsure
- [x] 3 Retrieval
- [x] 4 Agent and MCP
- [x] 5 Evaluation
- [x] 6 Product and interface
- [x] 7 Reliability and security
- [x] 8 Demo and deployment (static homepage and demo online, full app runs locally)
- [x] 9 Portfolio package
- [x] Interface redesign: audit, design system, homepage, demo, app pages, three review rounds,
  static build. See docs/design/. Merged.
- [x] Online: https://aerotrace-inspect.pages.dev (Cloudflare Pages, free plan). Repository public.

## Decisions
- ADR 1: modular monolith, PostgreSQL for everything stateful, ONNX Runtime for serving.
- Splits: fit / calib / support / val / test, written with hashes to `evals/manifests/mvtec_splits.csv`. The test split is protected by a ledger.
- VisA is used only as an unrelated domain for the drift test, so only the first 402 MB of the archive is downloaded.

- The detector, prompts and safety rules are frozen for the final evaluations. Vision release: `1a871c75e1c3` (called `bdda8141fe0d` in the reports, see the model card).

## Status
- Final vision test: scored once on 23 December 2026. Nuts match the public library, screws are clearly worse than on validation. Reported as it is, see docs/LIMITS.md.
- Interface: all browser tests pass on laptop, phone and dark mode, and every page was looked at.
- Live site, 23 December 2026: 17 of 17 public tests pass in Chromium, Firefox and WebKit. Lighthouse on a simulated phone,
  three runs each: homepage performance 95 to 96, demo 95 to 96, accessibility 100, best practices 96, SEO 100. Main photo after
  2.7 s (homepage) and 2.8 s (demo).

- Agent evaluation: 86 cases, four systems, three runs each. The full agent is right in all of them, and so are the rules in code without a model. See docs/EVALUATION.md.
- Container: browser tests pass in live and recorded mode. Problems found there and fixed: too much memory, recordings that were not found on Linux, sign-out that ended on an error page.

## Next step
1. Try the live pages on a real phone and with a screen reader.
2. Bring the main photo below 2.5 s on a simulated slow phone (2.7 s now).
3. Review the agent cases (`evals/cases/agent_v1.jsonl`) by hand and set `human_reviewed`.
4. Collect photos from a second source for calibration, then improve the screw detector.
