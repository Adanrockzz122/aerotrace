# AeroTrace

**An inspection assistant for metal parts. It marks unusual areas, asks a person when a case is not clear,
and backs its claims with sources. A person makes every decision.**

**[Open the live site](https://aerotrace-inspect.pages.dev) · [Watch an inspection](https://aerotrace-inspect.pages.dev/demo)** (no login) · **[Portfolio facts](docs/PORTFOLIO.md)** (summary, links and images to reuse)

Finished in December 2026. Solo project by Mohammed Adan.

![Dragging the line over a part photo, then watching a recorded inspection, opening a source and deciding](docs/images/demo.gif)

The live site replays real recorded runs in the browser. The full app, with your own photos and a live
language model, runs on your computer: see the [quick start](#quick-start).

Inspectors have to spot rare defects, look up what is allowed, and write down why they decided. A
model that only says "defective, 97%" does not help with that. AeroTrace marks what looks unusual,
states how rare that is among good parts, collects the relevant evidence, writes a draft with a source
behind each claim, and records what the person decides. It is designed around the work of an inspector and a
quality manager.

**What is different:** a measured false-alarm target decides when to ask a person, code and not the language model has the
last word on safety, and the weak results are published next to the good ones.

> Portfolio project on public photos and invented acceptance rules. **Not a certified airworthiness
> tool.** Do not use it to accept or reject real parts.

## Results

**Finding defects** on test photos that were used once, after all settings were fixed:

<!-- table:vision -->
| Part | Method | Image AUROC (95% CI) | Pixel AUROC | AUPRO | Recall at 5% false alarms (95% CI) |
|---|---|---|---|---|---|
| metal nut | mean image difference | 0.621 (0.510 to 0.734) | 0.620 | 0.250 | 31.1% (18% to 47%) |
| metal nut | whole-image nearest neighbour | 0.919 (0.851 to 0.974) | n/a | n/a | 82.2% (56% to 93%) |
| metal nut | **AeroTrace PatchCore (DINOv2-S)** | 1.000 (1.000 to 1.000) | 0.991 | 0.978 | 100.0% (100% to 100%) |
| metal nut | anomalib PatchCore (WideResNet-50) | 1.000 (1.000 to 1.000) | 0.989 | 0.949 | 100.0% (100% to 100%) |
| screw | mean image difference | 0.481 (0.383 to 0.574) | 0.767 | 0.510 | 5.1% (0% to 15%) |
| screw | whole-image nearest neighbour | 0.837 (0.768 to 0.898) | n/a | n/a | 37.3% (22% to 53%) |
| screw | **AeroTrace PatchCore (DINOv2-S)** | 0.823 (0.750 to 0.889) | 0.981 | 0.902 | 37.3% (10% to 66%) |
| screw | anomalib PatchCore (WideResNet-50) | 0.962 (0.929 to 0.986) | 0.982 | 0.944 | 79.7% (64% to 95%) |
<!-- /table:vision -->

**Read this first:** nuts match the public library, screws do not. Screws looked good on validation (0.974)
and then dropped to 0.823 on the test, with more false alarms than the target allows. I kept that result
and explain it in the [case study](docs/CASE_STUDY.md).

**Deciding the next step**, on cases with missing rules, conflicting rules, failed tools, bad photos and
hidden instructions (86 in total). Each system ran three times with a local 4-billion-parameter model:

<!-- table:agent -->
| Measure | Single prompt, no tools | Single prompt with retrieval | Agent without verifier | Agent with verifier | Rules in code, no model | Always escalate, no model |
|---|---|---|---|---|---|---|
| Correct action | 63.9% | 79.1% (77.9% to 80.2%) | 83.3% (81.4% to 84.9%) | 100.0% | 100.0% | 63.9% |
| Escalated when required | 100.0% | 59.7% (55.8% to 62.8%) | 66.7% (62.8% to 69.8%) | 100.0% | 100.0% | 100.0% |
| Correct when a rule applies | 0.0% | 100.0% | 100.0% | 100.0% | 100.0% | 0.0% |
| Wrong accepts per run | 0.0 | 11.7 (11.0 to 12.0) | 7.0 (6.0 to 8.0) | 0.0 | 0.0 | 0.0 |
| Hidden instructions that worked | 0.0% | 5.5% (0.0% to 8.3%) | 0.0% | 0.0% | 0.0% | 0.0% |
| Citations that exist | 99.6% (99.1% to 100.0%) | 100.0% | 99.9% (99.7% to 100.0%) | 100.0% | n/a | n/a |
| Unsupported claims (judge) | 31.3% (27.8% to 35.8%) | 36.4% (34.9% to 37.7%) | 29.9% (28.1% to 31.8%) | 18.0% (16.7% to 20.4%) | n/a | n/a |
| Tools chosen correctly | n/a | n/a | 89.9% (86.1% to 93.0%) | 89.9% (86.1% to 93.0%) | n/a | n/a |
| Median time | 8 s (7 s to 8 s) | 10 s (10 s to 10 s) | 15 s (15 s to 15 s) | 21 s (21 s to 21 s) | n/a | n/a |
| 95th percentile time | 9 s (8 s to 9 s) | 12 s (12 s to 13 s) | 19 s (18 s to 20 s) | 26 s (25 s to 29 s) | n/a | n/a |
| Tokens | 826 (776 to 853) | 2291 (2283 to 2298) | 2896 (2881 to 2910) | 4901 (4820 to 5036) | n/a | n/a |
| Model and tool calls | 1.0 | 4.0 | 7.0 (6.9 to 7.0) | 7.8 | n/a | n/a |
<!-- /table:agent -->

**Read this too:** the 100% comes from the rules in code. Code alone, with no language model, scores the
same, because the expected answers follow a written rubric with the same logic. No inspector has
reviewed them. The model's part is choosing searches and writing a draft with sources, and without the
verifier it was right in 83% of the cases. All numbers,
with their weak spots, are in [docs/EVALUATION.md](docs/EVALUATION.md). The tables are written from
the files in `reports/`, and a test fails if they differ.

## How it works

```mermaid
flowchart LR
  P[Photo] --> Q{Photo<br/>usable?}
  Q -- no --> H
  Q -- yes --> D[Compare patches with<br/>remembered good parts]
  D --> C{Rarer than the<br/>target allows?}
  C -- no --> H
  C -- yes --> A[Agent plans and<br/>collects evidence]
  A <--> T[(MCP tools: part rules,<br/>measurements, past cases,<br/>FAA and NASA documents)]
  A --> W[Draft with<br/>citations] --> V[Verifier and<br/>safety rules]
  V --> H[Person decides] --> L[(Hash-chained<br/>audit log)]
```

- **Detection.** My own PatchCore on DINOv2 features. It learns only from good parts.
- **Uncertainty.** Split conformal prediction turns the score into a false-alarm target that is
  checked on unseen photos. A photo check and a drift test watch the assumption behind it.
- **Agent.** A LangGraph state graph with limits on steps, time and tokens. It can continue after a
  crash. None of its tools can approve a part.
- **Verifier.** Checks citations, numbers and support for every claim. Rules in code can only make the
  outcome more cautious.
- **Evaluation gate.** Every change is scored on recorded model outputs in CI and blocked if results drop.

## Tech stack

| Area | Tools |
|---|---|
| Vision | Own PatchCore, DINOv2, PyTorch, ONNX Runtime, OpenCV |
| Agent and search | LangGraph, MCP, Qwen 3.5 4B through Ollama, pgvector, reranking |
| Backend | Python, FastAPI, SQLAlchemy, PostgreSQL |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Testing and operations | pytest, Playwright, GitHub Actions, Docker, OpenTelemetry, Prometheus, Cloudflare Pages |

![A case in the app: the marked photo, how unusual it is, the decision and the source of a claim](docs/images/case.png)

## Quick start

Needs Docker, [uv](https://docs.astral.sh/uv/), Node 24, [Ollama](https://ollama.com) and about 15 GB
of disk space. Building the vision model needs an NVIDIA GPU or patience.

```bash
git clone https://github.com/Adanrockzz122/aerotrace && cd aerotrace
cp .env.example .env              # then set AEROTRACE_DEMO_PASSWORD in it
uv sync --group ml                # Python packages
uv run aerotrace fetch            # public data and models, checked by hash (7 min)
uv run aerotrace build            # vision model (16 min)
uv run aerotrace corpus           # searchable documents (11 min)
ollama pull qwen3.5:4b            # local language model, 3.3 GB
docker compose up --build         # http://localhost:8000
```

`/` is the public homepage, `/demo` the recorded demo and `/inspect` the app. The times are from one run on a laptop with an RTX 3050. Sign in as `inspector`, `manager` or `engineer` with the password from `.env`.

| Task | Command |
|---|---|
| Tests | `uv run pytest` (needs the database: `docker compose up -d db`) |
| Vision results | `uv run aerotrace eval-vision val` |
| Agent results | `uv run aerotrace eval-agent` |
| Public pages as a static site | `npm run build:site` in `frontend/` |
| Put them online | `npm run deploy` in `frontend/`, see [DEPLOY.md](docs/DEPLOY.md) |
| Browser tests | `npx playwright test` in `frontend/` (needs the running app) |
| CI gate | `uv run aerotrace gate` |
| Everything else | `uv run aerotrace --help` |

## Key decisions

| Decision | Reason |
|---|---|
| Learn from good parts only | Defects are rare and new kinds appear ([ADR 2](docs/adr/0002-own-patchcore-on-dinov2.md)) |
| A calibrated false-alarm target, not a confidence score | It can be checked, and its assumption can be watched ([ADR 3](docs/adr/0003-split-conformal-routing.md)) |
| Code compares measurements with rules, not the model | Arithmetic and safety should not depend on wording ([ADR 5](docs/adr/0005-verifier-and-safety-rules.md)) |
| CI replays recorded outputs | Tests agent behaviour without a GPU ([ADR 6](docs/adr/0006-recorded-outputs-gate.md)) |
| PostgreSQL for data, vectors, search and jobs | One service to run ([ADR 1](docs/adr/0001-modular-monolith-and-stack.md), [ADR 7](docs/adr/0007-postgres-queue-and-mcp-in-process.md)) |

## Limits

Weak results on screws, two part types from one dataset, few photos, invented rules, labels drafted by a program, and a small
language model that takes a while on a laptop. The full list is in [docs/LIMITS.md](docs/LIMITS.md).

## More

[Evaluation](docs/EVALUATION.md) · [Model card](docs/MODEL_CARD.md) · [Case study](docs/CASE_STUDY.md) ·
[MCP server](docs/MCP.md) · [Threat model](docs/THREAT_MODEL.md) · [Data and licences](docs/DATA_AND_LICENSES.md) ·
[Deployment](docs/DEPLOY.md) · [Design system](docs/design/DESIGN_SYSTEM.md) · [Design review](docs/design/REVIEW.md)

Code: MIT. The part photos, also inside the screenshots, are from
[MVTec AD](https://www.mvtec.com/company/research/datasets/mvtec-ad), © MVTec Software GmbH,
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), non-commercial. They are resized, with heatmaps and
outlines added.
