# Evaluation

Every table is written by `uv run aerotrace tables` from the files in `reports/`. A test fails when
they do not match.

## 1. Finding defects

Photos: MVTec AD metal nuts and screws. The split is fixed in `evals/manifests/mvtec_splits.csv`. All
settings were chosen on validation photos. The test photos were scored after everything was fixed.

<!-- table:vision -->
<!-- /table:vision -->

"Simple baseline" compares each photo with the average good photo, pixel by pixel. "anomalib" is the
public PatchCore implementation with its default settings (WideResNet-50, 224 px), so it differs from
ours in the network and the resolution, not only in the code. The intervals come from resampling the
test photos 2,000 times.

## 2. Knowing when it is unsure

The target is the share of good parts that may be sent for investigation. "Measured" is what happened
on the test photos.

<!-- table:conformal -->
<!-- /table:conformal -->

**Screws miss the target.** Most of their false alarms are good photos from the dataset's own test
folder, a source that calibration never saw. [LIMITS.md](LIMITS.md) has the details. The settings were
not changed afterwards.

The guarantee is about the average over many calibration sets, and only holds for photos from the same
source. With so few good test photos the intervals are wide.

**Bad photos.** Validation photos altered on purpose:

<!-- table:quality_gate -->
<!-- /table:quality_gate -->

**Drift.** How often a group of photos raises the drift alarm:

<!-- table:drift -->
<!-- /table:drift -->

## 3. Size and speed

<!-- table:onnx -->
<!-- /table:onnx -->

\* On the validation photos plus the defect-type examples, to compare the two precisions with each other.
The values differ from section 1 for that reason. The released system uses the fp32 file.

## 4. Finding the right page

50 questions, 42 of them answerable from the documents. The questions were drafted with a machine and
**still need review by a person**.

<!-- table:retrieval -->
<!-- /table:retrieval -->

## 5. The agent

The expected actions come from a written rubric (`evals/RUBRIC.md`) applied by code to parts and rules
invented for this demo. They were **not reviewed by an inspector**. Every system was run three times
with different seeds. A range in brackets is the lowest and highest run.

<!-- table:agent -->
<!-- /table:agent -->

<!-- table:agent_groups -->
<!-- /table:agent_groups -->

"Unsupported claims" is decided by a language model as judge, so read it with the judge's own error
rate in `reports/agent_eval.json`.

## 6. The claim checker

30 pairs that were not used to choose the threshold:

<!-- table:verifier -->
<!-- /table:verifier -->

## Run it again

| Command | Needs |
|---|---|
| `uv run aerotrace eval-vision val`, then `test` | data and models |
| `uv run aerotrace eval-retrieval` | database |
| `uv run aerotrace eval-verifier` | models |
| `uv run aerotrace eval-agent` | Ollama and database, several hours |
| `uv run aerotrace gate` | nothing else, about a minute |
| `uv run aerotrace tables` | the reports |
