# AeroTrace: facts for a portfolio page

Everything needed to describe this project somewhere else: text to copy, results, links and images. The results table is
written from the files in `reports/`, and a test fails if it differs.

## Summary

| | |
|---|---|
| Name | AeroTrace |
| One line | An inspection assistant for metal parts that marks unusual areas, shows its sources and leaves the decision to a person |
| Status | Finished and online as a recorded demo. The full app runs locally |
| Date | December 2026 |
| Role | Solo project by Mohammed Adan: detector, agent, evaluation, app, design and documentation |
| Type | Portfolio project, not a product. No customers or real users |

**Description.** AeroTrace checks photos of metal parts, marks what looks unusual and states how rare that is among good
parts. For unclear cases, an AI agent running on the laptop looks up part rules, past cases and FAA and NASA documents, and
writes a draft with sources. Code checks the draft, and a person makes and signs every decision.

**Problem.** Inspectors have to spot rare defects, look up what is allowed and write down why they decided. A model that
only says "defective, 97%" does not help with the last two.

**Who it is for.** It is designed around the work of an inspector and a quality manager. No real inspector has used it.

## What makes it different

- **It knows when to ask.** A calibrated false-alarm target decides which photos need a person, not a made-up confidence score.
- **Code has the last word on safety.** The language model searches and writes. Rules in code can only make the outcome more
  cautious, and no tool can approve a part.
- **Sources can be checked.** Claims link to the record or document passage they came from, and a verifier removes claims
  that their source does not support.
- **Weak results are published.** The final test was scored once. The poor result on screws was kept and explained.
- **It runs locally.** No paid AI service is needed.

## How it works, step by step

1. A person chooses the part and uploads a photo. Blurred, dark or unrelated photos go straight to a person.
2. The detector, which has learned only from good parts, compares the photo with them and marks unusual areas.
3. Calibration turns the score into "how rare is this among good parts?". Clear photos pass without the language model.
4. For the rest, the agent plans searches and collects part rules, measurements, past cases and documents.
5. It writes a draft with a source for each claim. The verifier and the safety rules check it.
6. The person accepts, rejects, sends to rework or escalates. Going against the suggestion needs a reason.
7. Every step goes into an audit log in which later changes become visible.

**Main features:** heatmap and outlined regions, cited drafts, case history, printable report, audit log, a page with all
measured results, three user roles, light and dark mode.

## Tech stack

| Area | Tools |
|---|---|
| Computer vision | Own PatchCore detector, DINOv2, PyTorch (training), ONNX Runtime (serving), OpenCV |
| Uncertainty | Split conformal prediction, drift test, photo quality check |
| Agent and language model | LangGraph, Model Context Protocol (MCP), Qwen 3.5 4B through Ollama |
| Search | PostgreSQL full-text search, pgvector, bge-small embeddings, MiniLM reranking |
| Backend | Python, FastAPI, SQLAlchemy, Alembic, PostgreSQL |
| Frontend | React, TypeScript, Vite, Tailwind CSS, TanStack Query |
| Testing and operations | pytest, Playwright, axe, GitHub Actions, Docker, OpenTelemetry, Prometheus |
| Hosting | Cloudflare Pages (homepage and demo only) |

## Results

<!-- table:portfolio -->
| What was measured | Result | What it means |
|---|---|---|
| Finding defects, metal nut, AUROC, 47 good and 45 defective photos | 1.000, public library 1.000 | Strong: level with a well-known public library on this small test |
| Finding defects, screw, AUROC, 81 good and 59 defective photos | 0.823, public library 0.962 | **Weak:** clearly behind the public library |
| At a 5% false-alarm target, metal nut | 2/47 false alarms, 0/45 defects missed | The target held |
| At a 5% false-alarm target, screw | 16/81 false alarms, 17/59 defects missed | **Weak:** the target failed and many defects passed as good |
| Correct next step, language model agent alone, 86 cases, 3 runs each | 83.3% | The model alone is not safe enough |
| Correct next step, agent with the checks in code | 100.0% | The checks earn this, not the model: rules with no model also reach 100.0% |
| Claims the automatic judge found unsupported, final drafts | 18.0% | **Weak:** a person still has to read the draft |
| Median time per case | 21 s | On a laptop with a 6 GB graphics card |
<!-- /table:portfolio -->

AUROC is the chance that a random defective photo scores higher than a random good one: 1.0 is perfect, 0.5 is guessing.

**Do not quote the 100% alone.** The expected answers follow the same logic as the rules in code, and no inspector has
reviewed them. Full tables with intervals: [EVALUATION.md](EVALUATION.md) and the [README](../README.md#results).

## Limits to mention

- Not a certified airworthiness tool. It must not be used to accept or reject real parts.
- Two part types from one public dataset. Weak on screws.
- Acceptance rules, part records and past cases are invented for the demo.
- The live site replays recorded runs. It has no upload, no sign-in and no live model.

More: [LIMITS.md](LIMITS.md).

## Links

- Live site: https://aerotrace-inspect.pages.dev
- Demo, no login: https://aerotrace-inspect.pages.dev/demo
- Code: https://github.com/Adanrockzz122/aerotrace
- Case study: https://github.com/Adanrockzz122/aerotrace/blob/main/docs/CASE_STUDY.md

## Images

| Image | Direct link | Size | Alt text |
|---|---|---|---|
| Screenshot | https://raw.githubusercontent.com/Adanrockzz122/aerotrace/main/docs/images/case.png | 1440 × 1160 | An AeroTrace case: a metal nut with a scratch outlined on a heatmap, how unusual it is, the inspector's decision, and the rule behind the suggestion |
| Animation | https://raw.githubusercontent.com/Adanrockzz122/aerotrace/main/docs/images/demo.gif | 760 × 484 | Dragging the line over a part photo, then watching a recorded inspection, opening a source and deciding |
| Social preview | https://aerotrace-inspect.pages.dev/social.png | 1200 × 630 | The AeroTrace name and the words "Find the defect, and see the evidence behind it" beside a metal nut, half photo and half heatmap |

Copy the images to your own site instead of linking to them, so that they keep working.

**Credit to show near the images:** Part photo: [MVTec AD](https://www.mvtec.com/company/research/datasets/mvtec-ad),
© MVTec Software GmbH, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), changed: resized, with
heatmap and outlines added.

These three images are shared under the same licence, for non-commercial use only. The code is MIT.
