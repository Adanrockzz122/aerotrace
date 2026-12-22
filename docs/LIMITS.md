# Known limits

AeroTrace is a portfolio project. It is **not** a certified inspection or airworthiness tool.

## Evidence

- **Two part types, few photos.** 335 metal nut and 480 screw photos from one public dataset with constant light and position. Nothing here says how it works on a real production line.
- **Invented rules.** Acceptance limits, parts and past cases were written for the demo. The area limits were placed inside the range seen on validation photos so that both outcomes occur.
- **Machine-drafted labels.** The search questions, claim pairs and agent cases were drafted by a program and have not been reviewed by a qualified person. `human_reviewed` is false until someone does.
- **The rules in the test cases look like the rules in the code.** The rubric was written separately from the agent's safety checks, but both follow the same idea of a good decision. High scores show that the system follows the rubric, not that an inspector would agree.
- **Choices on small sets.** Detector settings, search mode and prompts were chosen on validation or development data with a few dozen examples. Differences of a few points there mean little.

## Vision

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
<!-- /table:load -->

- One process, one laptop. Login and upload limits are kept in memory per process.
- A signed session cannot be cancelled before it expires (8 hours).
- All signed-in users can see all cases. There is no separation between customers.
- The audit chain shows tampering but does not prevent it. An administrator of the database could rebuild it.
- Backups, single sign-on, encryption at rest and deletion of old photos are not built.
