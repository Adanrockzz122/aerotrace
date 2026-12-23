# Interview guide

First each part in simple words, then 40 questions. Measured numbers are left out on purpose: they
are in the README and in `reports/`, and change when the evaluation is run again. Learn them from there.

## Each part in simple words

| Part | What it does | Why this choice | Alternative |
|---|---|---|---|
| Detector | Remembers what small patches of good parts look like. Marks patches unlike anything it remembers. | Good parts are easy to photograph, defects are rare | Train on labelled defects: better on known types, blind to new ones |
| Conformal calibration | Turns a score into "how rare is this among good parts?" | Gives a false-alarm target with a stated assumption | Pick a threshold by eye |
| Photo check | Refuses blurred, dark, bright or unrelated photos | A bad photo should not become a verdict | Trust every photo |
| Search | Finds pages in FAA and NASA documents by words and by meaning | Each catches what the other misses. The table decides the default. | Put whole documents in the prompt |
| Agent | Plans searches, collects evidence, writes a draft | The steps are fixed and limited, the content is flexible | A free loop: harder to limit and test |
| MCP server | Offers the tools through an open standard | The agent and outside programs share one tool layer | Direct function calls |
| Verifier | Checks each claim, then applies safety rules in code | Models write convincing mistakes | Ask the model to be careful |
| Audit log | Links each entry to the one before by hash | Changes become visible | An ordinary log table |
| Evaluation gate | Replays recorded outputs through new code | Works in CI without a GPU | Test only the code around the model |

## The problem and the design

**1. What does AeroTrace do?** It helps an inspector examine a photo of a metal part. It marks unusual
areas, says how rare the result is among good parts, collects evidence and writes a cited draft. A
person decides. Start at `services.py`.

**2. Why not let the AI approve parts?** A missed defect and a false alarm have very different costs, and
someone must be responsible. No tool can approve (`agent/mcp_server.py`), and only a signed-in person
can call `submit_review`.

**3. Why one application and not microservices?** One person runs it on one laptop. The packages are
separate, but a case, its job and its audit entry share one transaction. ADR 1.

**4. Why PostgreSQL for everything?** It does relational data, vectors, text search and a job queue well
enough at this size. One thing to back up, and changes that belong together are saved together.

**5. What is the hardest part?** Not the model calls. It is knowing whether the whole system is right:
labels, baselines, variance, and separating "the model was good" from "the safety rules saved it".

## Vision

**6. How does PatchCore work?** Cut good photos into patches, turn each into a vector, and keep a small set
that covers them all. For a new patch, find the closest remembered vector. A large distance means
unusual. `vision/patchcore.py`.

**7. Why DINOv2 and not a network trained on ImageNet labels?** It was trained without labels to describe
image content, and its patch features work well for matching. The anomalib comparison uses an
ImageNet WideResNet, so the table shows the difference.

**8. What is the coreset?** A small subset of the patches, chosen so that every patch is close to a kept
one. It makes the search faster. `training/build.py`.

**9. What are AUROC and AUPRO?** AUROC is the chance that a random defective photo scores higher than a
random good one. AUPRO measures how well each defective region is covered while few good pixels are
marked. Large defects cannot hide small ones. `vision/metrics.py`.

**10. How did you know your metric code is right?** One test compares AUROC with scikit-learn, others use
cases with known answers. `tests/test_vision_core.py`.

**11. How did you choose the settings?** On validation photos only. The test split has a ledger that
records its use. `training/splits.py`, `reports/vision_tuning.json`. **Be open about the result:** nuts were fine, screws dropped
from 0.974 on validation to 0.823 on the test, below the anomalib library (0.962). Validation had 20 good
screws from one folder, so it was too easy. I did not tune afterwards, because then the test would no
longer be a test. `docs/LIMITS.md`.

**12. Why ONNX, and is it the same model?** The server does not need PyTorch, so the image is smaller. The
export step compares both outputs and fails above a tolerance. `training/export.py`.

**13. Did 8-bit weights help?** Yes, in the benchmark: smaller, faster, less memory and about the same
accuracy (`reports/onnx_benchmark.json`). The release still uses the full weights, because it was already
frozen for the final test when this was measured. It is the next thing to change.

**14. How does it name the defect type?** It compares the marked area with the average of a few labelled
examples per type. If none is close enough, it says "unknown". `vision/defect_type.py`.

## Uncertainty

**15. Explain conformal prediction simply.** Score 60 good parts that the model has not remembered. If a new
part scores higher than nearly all of them, that is rare for a good part. The p-value is that rarity.
`uncertainty/conformal.py`.

**16. What exactly is guaranteed?** If new good parts come from the same source as the calibration parts,
the false-alarm rate is at most the target, averaged over calibration sets. Nothing is promised about
missed defects.

**17. When does it break?** When the photos change: other light, another camera, another part. It
broke in my own test: 20% false alarms on screws with a 5% target, mostly on photos from a folder that
calibration never saw. So there is a
photo check on each image and a drift test on groups. `vision/quality.py`, `uncertainty/drift.py`.

**18. Is the p-value the probability of a defect?** No. That would need the share of defective parts. The
interface says so beside the number.

**19. How does the drift test work?** It compares the group of recent photos with the calibration photos. It
shuffles the labels many times to see how large a difference chance would give. `detect_drift`.

**20. Why three routes?** Clear pass, needs investigation, unusable image. "I cannot judge this photo" must
not look like "good" or "defective". `uncertainty/routing.py`.

## Retrieval

**21. How are documents cut into pieces?** By their own headings, with page numbers kept, so each citation
can point to a page. `training/corpus.py`.

**22. Why two kinds of search?** Word search finds exact terms such as a part standard. Vector search finds
the same meaning in other words. `retrieval/search.py`.

**23. How are they combined?** Reciprocal rank fusion: each list gives points by position. It needs no shared
scale between the two scores. `fuse`.

**24. What does the reranker do?** It reads the question and one passage together, which is more precise and
much slower. So it only sees the best candidates.

**25. How good is your test set?** Small, written by me with machine help, and marked as not independently
reviewed. It includes questions that the documents cannot answer. `evals/data/retrieval_questions.jsonl`.

## Agent and MCP

**26. Is it really an agent?** The model decides what to look up and how to write the draft. The order of the
steps is fixed in a graph. That is deliberate: it can be limited and tested. `agent/graph.py`.

**27. What are the limits?** Tool calls, tokens, total time, time per tool, and one revision. When one is
reached, the run ends with a draft that says "escalate" and why.

**28. What happens if the server dies during a run?** State is saved after every step in PostgreSQL. The job
is taken again and continues from there. `test_an_interrupted_run_continues_from_the_last_saved_step`.

**29. Why does code add tools that the model forgot?** The part's rules decide the action, so that evidence is
not optional. The plan still records what the model itself chose, and the evaluation scores only
that. `_with_required`.

**30. What is MCP and why use it?** An open protocol for tools. The same server serves the built-in agent and
any other client. `docs/MCP.md` shows how to connect one.

**31. How do you handle prompt injection?** In layers. Suspicious text is removed before the model sees it.
Evidence is fenced as data. The action must match a rule that code checked. No tool can approve. The
evaluation includes attacks written to avoid the filter.

**32. How does the verifier work?** Does the cited evidence exist? Are the numbers in it? Does a small
entailment model, together with word overlap, say the evidence supports the claim?
`agent/verifier.py`.

**33. How often is the verifier wrong?** `reports/verifier.json` has the agreement with labelled pairs, on a
part of the data that was not used to choose the threshold.

## Evaluation

**34. How were the agent cases made?** Real vision results combined with parts, rules, failures and attacks.
Expected answers follow a written rubric (`evals/RUBRIC.md`) that code applies. They were not reviewed
by an outside expert, and the report says so.

**35. If a rule gives the label, why not use only the rule?** For the final action, you could. I measured it:
"Rules in code, no model" scores the same 100% as the full agent. Say this before you are asked. The
model's work is the search, the explanation and the citations. Without the verifier its action was
right in 83% of the cases, which is why the code has the last word.

**36. Can you trust a model as judge?** Only as far as it agrees with labelled examples. That agreement is
measured and printed beside the result. `evaluation/judge.py`.

**37. How does the CI gate work without a model?** The live run records every reply. CI runs the current code
on the recordings and compares the scores with fixed limits. A changed prompt has no recording, so it
is blocked until evaluated. ADR 6, `tests/test_reports.py`.

## Reliability and next steps

**38. What if the language model is down?** The photo is still analysed and the case goes to a person. The
health check says "degraded". `test_language_model_down_still_gives_a_reviewable_case`.

**39. Is the audit log tamper-proof?** No, it shows tampering. A database administrator could rebuild the
whole chain. Storing the latest hash elsewhere would reveal that. `audit.py`.

**40. What would you need before real use?** Photos from the real line, limits from the design authority,
labels from qualified inspectors, a study of missed defects by size, single sign-on, and a formal
approval process. `docs/LIMITS.md`.
