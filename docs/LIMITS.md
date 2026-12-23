# Known limits

AeroTrace is a portfolio project. It is **not** a certified inspection or airworthiness tool.

## Evidence

- **Two part types, few photos.** 335 metal nut and 480 screw photos from one public dataset with constant light and position. Nothing here says how it works on a real production line.
- **Invented rules.** Acceptance limits, parts and past cases were written for the demo. The area limits were placed inside the range seen on validation photos so that both outcomes occur.
- **Machine-drafted labels.** The search questions, claim pairs and agent cases were drafted by a program and have not been reviewed by a qualified person. `human_reviewed` is false until someone does.
- **The rules in the test cases look like the rules in the code.** The rubric was written separately from the agent's safety checks, but both follow the same idea of a good decision. Code with no language model also scores 100% on the action. High scores show that the system follows the rubric, not that an inspector would agree.
- **Choices on small sets.** Detector settings, search mode and prompts were chosen on validation or development data with a few dozen examples. Differences of a few points there mean little.

## Vision

- **Screws are weak, and validation did not show it.** Image AUROC was 0.974 on validation and 0.823 on the final test. The anomalib comparison reached 0.962 on the same test photos. At the 5% target, 16 of 81 good screws (20%) were flagged and 17 of 59 defective ones passed, 10 of them with a changed tip ("manipulated front").
- **Why the target failed for screws.** Validation and calibration used good photos from the dataset's training folder only. Of the good test photos from that folder, 4 of 40 were flagged. Of those from the dataset's own test folder, 12 of 41 were. The second group seems to look a little different, which is the case the guarantee does not cover. The settings were left as they were, because changing them now would mean tuning on the test photos.
- **Upside-down nuts are treated as unusable photos.** They look too different from the reference photos, so the photo check sends them to a person without marking a defect. That is safe, but the rule for flipped nuts is never reached.
- **Area is not size.** There is no physical scale, so regions are measured in pixels and percent of the photo. Marked regions are also somewhat larger than the defect.
- **The type suggestion is often wrong or "unknown".** It has seven examples per type. A wrong type can pick a wrong rule, so the reviewer must check it against the photo.
- **The false-alarm target is an average.** With 60 and 80 calibration photos the real rate for this one calibration set can be higher or lower. It does not limit missed defects.

## Language model

- **A small local model.** It is slow on this laptop (see the evaluation) and its text is plain.
- **The claim checker makes mistakes** in both directions. See `reports/verifier.json`.
- **The injection filter is a word pattern.** It can be avoided. The later checks do not depend on it.

## Operation

<!-- table:load -->
| People at once | Requests per second | Median | 95th percentile | Errors |
|---|---|---|---|---|
| 1 | 93.9 | 8 ms | 16 ms | 0 |
| 5 | 101.0 | 42 ms | 122 ms | 0 |
| 20 | 87.0 | 203 ms | 392 ms | 0 |
| 50 | 91.1 | 521 ms | 890 ms | 0 |

Reading pages, 8 seconds per row, server and test on the same laptop.
Photos are analysed one after another: 18.1 per minute on the CPU. Of 12 sent at once, 1 were refused by the per-user limit and the last result took 30.5 s.
Peak memory of the container during this test: 1.29 GiB.
<!-- /table:load -->

- One process, one laptop. Login and upload limits are kept in memory per process.
- A signed session cannot be cancelled before it expires (8 hours).
- All signed-in users can see all cases. There is no separation between customers.
- The audit chain shows tampering but does not prevent it. An administrator of the database could rebuild it.
- Backups, single sign-on, encryption at rest and deletion of old photos are not built.
