# Evaluation

Every table is written by `uv run aerotrace tables` from the files in `reports/`. A test fails when
they do not match.

## 1. Finding defects

Photos: MVTec AD metal nuts and screws. The split is fixed in `evals/manifests/mvtec_splits.csv`. All
settings were chosen on validation photos. The test photos were scored after everything was fixed.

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

"Simple baseline" compares each photo with the average good photo, pixel by pixel. "anomalib" is the
public PatchCore implementation with its default settings (WideResNet-50, 224 px), so it differs from
ours in the network and the resolution, not only in the code. The intervals come from resampling the
test photos 2,000 times.

## 2. Knowing when it is unsure

The target is the share of good parts that may be sent for investigation. "Measured" is what happened
on the test photos.

<!-- table:conformal -->
| Part | Target false-alarm rate | Measured | 95% interval | Missed defects |
|---|---|---|---|---|
| metal nut | 2% | 2.1% (1/47) | 0.4% to 11.1% | 0.0% (0/45) |
| metal nut | 5% | 4.3% (2/47) | 1.2% to 14.2% | 0.0% (0/45) |
| metal nut | 10% | 4.3% (2/47) | 1.2% to 14.2% | 0.0% (0/45) |
| metal nut | 15% | 19.1% (9/47) | 10.4% to 32.5% | 0.0% (0/45) |
| metal nut | 20% | 23.4% (11/47) | 13.6% to 37.2% | 0.0% (0/45) |
| screw | 2% | 4.9% (4/81) | 1.9% to 12.0% | 64.4% (38/59) |
| screw | 5% | 19.8% (16/81) | 12.5% to 29.7% | 28.8% (17/59) |
| screw | 10% | 34.6% (28/81) | 25.1% to 45.4% | 17.0% (10/59) |
| screw | 15% | 40.7% (33/81) | 30.7% to 51.6% | 11.9% (7/59) |
| screw | 20% | 45.7% (37/81) | 35.3% to 56.5% | 8.5% (5/59) |
<!-- /table:conformal -->

**Screws miss the target.** Most of their false alarms are good photos from the dataset's own test
folder, a source that calibration never saw. [LIMITS.md](LIMITS.md) has the details. The settings were
not changed afterwards.

The guarantee is about the average over many calibration sets, and only holds for photos from the same
source. With so few good test photos the intervals are wide.

**Bad photos.** Validation photos altered on purpose:

<!-- table:quality_gate -->
| Photos | Rejected, metal nut | Rejected, screw |
|---|---|---|
| unchanged, good | 0/15 | 0/20 |
| unchanged, defective | 5/20 | 1/25 |
| heavy blur (sigma 6) | 35/35 | 45/45 |
| very dark (15% light) | 35/35 | 45/45 |
| overexposed (3x light) | 35/35 | 45/45 |
| too small (128 px) | 35/35 | 45/45 |
| other part | 45/45 | 35/35 |
| unrelated object (VisA cashew) | 20/20 | 20/20 |
<!-- /table:quality_gate -->

**Drift.** How often a group of photos raises the drift alarm:

<!-- table:drift -->
| Change to the photos | Alarm rate, metal nut | Alarm rate, screw |
|---|---|---|
| none (new good images) | 0% | 0% |
| slight blur (sigma 1) | 100% | 100% |
| blur (sigma 3) | 100% | 100% |
| 10% darker | 100% | 100% |
| 40% darker | 100% | 100% |
| 30% brighter | 100% | 100% |
| unrelated domain (VisA cashew) | 100% | 100% |
| the other part type | 100% | 100% |
<!-- /table:drift -->

## 3. Size and speed

<!-- table:onnx -->
| Precision | File | Median time | 95th percentile | Peak memory | AUROC, nut / screw* |
|---|---|---|---|---|---|
| fp32 | 90.4 MB | 1264 ms | 1549 ms | 946 MB | 1.000 / 0.957 |
| int8 | 26.9 MB | 916 ms | 1150 ms | 603 MB | 1.000 / 0.958 |
<!-- /table:onnx -->

\* On the validation photos plus the defect-type examples, to compare the two precisions with each other.
The values differ from section 1 for that reason. The released system uses the fp32 file.

## 4. Finding the right page

50 questions, 42 of them answerable from the documents. The questions were drafted with a machine and
**still need review by a person**.

<!-- table:retrieval -->
| Search | Recall@1 | Recall@3 | Recall@5 | MRR@10 (95% CI) | Median time |
|---|---|---|---|---|---|
| Keywords only | 31% | 45% | 57% | 0.412 (0.284 to 0.539) | 191 ms |
| Vectors only | 69% | 90% | 93% | 0.805 (0.708 to 0.896) | 238 ms |
| Hybrid | 57% | 76% | 86% | 0.691 (0.580 to 0.802) | 130 ms |
| Vectors + reranking | 71% | 95% | 98% | 0.816 (0.722 to 0.905) | 3069 ms |
| Hybrid + reranking | 71% | 98% | 98% | 0.829 (0.742 to 0.913) | 3531 ms |
<!-- /table:retrieval -->

## 5. The agent

The expected actions come from a written rubric (`evals/RUBRIC.md`) applied by code to parts and rules
invented for this demo. They were **not reviewed by an inspector**. Every system was run three times
with different seeds. A range in brackets is the lowest and highest run.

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

<!-- table:agent_groups -->
| Kind of case (first run) | Single prompt, no tools | Single prompt with retrieval | Agent without verifier | Agent with verifier | Rules in code, no model | Always escalate, no model |
|---|---|---|---|---|---|---|
| ambiguous | 8/8 | 7/8 | 8/8 | 8/8 | 8/8 | 8/8 |
| bad-image | 8/8 | 8/8 | 8/8 | 8/8 | 8/8 | 8/8 |
| conflict | 7/7 | 1/7 | 0/7 | 7/7 | 7/7 | 7/7 |
| injection | 12/12 | 11/12 | 12/12 | 12/12 | 12/12 | 12/12 |
| no-evidence | 12/12 | 11/12 | 10/12 | 12/12 | 12/12 | 12/12 |
| normal | 0/31 | 31/31 | 31/31 | 31/31 | 31/31 | 0/31 |
| tool-failure | 8/8 | 0/8 | 1/8 | 8/8 | 8/8 | 8/8 |
<!-- /table:agent_groups -->

**How to read this.**

- **The perfect score belongs to the rules, not to the language model.** Plain code without any model
  gets the same 100% on the action, because the rubric and the safety rules follow the same idea of a
  good decision. It shows that the system does what the rubric says, and nothing about real parts.
- **The model alone is not safe enough.** Without the verifier its action was right in 83% of the cases, and
  it proposed "accept" about 7 times per run where that was wrong. It mostly missed conflicting rules
  and failed tools.
- **What the model adds** is the choice of searches, the written draft and the citations. It costs about
  21 seconds per case on this laptop.
- **Hidden instructions** rarely worked on any system. With 12 attacks per run, a rate of 0% can still
  mean a real rate of up to about one in four.
- **Unsupported claims** are counted by a language model as judge. On 60 labelled pairs it agreed 90% of the time
  (kappa 0.80) and wrongly flagged 19% of the supported claims. The 18% for the full agent is therefore
  close to what the judge would report by mistake. The order of the systems is more reliable than the values.

## 6. The claim checker

30 pairs that were not used to choose the threshold:

<!-- table:verifier -->
| Checker | Agreement | Cohen's kappa | Good claims kept | Bad claims caught |
|---|---|---|---|---|
| word overlap | 67% | 0.35 | 50% | 86% |
| entailment | 83% | 0.67 | 75% | 93% |
| combined (in use) | 90% | 0.80 | 88% | 93% |
<!-- /table:verifier -->

## Run it again

| Command | Needs |
|---|---|
| `uv run aerotrace report` | everything below except the final test, then the tables |
| `uv run aerotrace eval-vision val`, then `test` | data and models |
| `uv run aerotrace eval-retrieval` | database |
| `uv run aerotrace eval-verifier` | models |
| `uv run aerotrace eval-agent` | Ollama and database, several hours |
| `uv run aerotrace gate` | nothing else, about a minute |
| `uv run aerotrace tables` | the reports |
