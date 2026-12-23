# Case study: building an inspector that knows when to ask

## The problem

An anomaly detector gives a number. An inspector needs more: where the mark is, what the rule for this
part says, how similar cases ended, and a record of who decided and why. I wanted to build the whole path
from the photo to the signed decision, and to find out honestly how far a small local setup gets.

## What I built

A photo goes through my own PatchCore detector. A calibrated threshold decides whether it needs
investigation. An agent then collects evidence through a fixed set of tools, writes a draft with a source
behind every claim, and a verifier removes claims that the sources do not support. Rules in code can make
the outcome more cautious, never less. A person decides, and the decision goes into a hash-chained log.

## What went wrong, and what I learned

**1. Validation was too easy.** Screws scored 0.974 image AUROC on validation. On the final test they
scored 0.823, below the public anomalib library at 0.962. Many false alarms came from good photos in a
folder that neither calibration nor validation had used. I had read the high number as success when it
came from 20 good photos of a single source. I kept the test result and did not tune again, because the
test photos had done their job. Next time, validation has to contain more than one source.

**2. The verifier was too strict.** At first the system escalated whenever one reason was not clearly
supported by its source. On the development cases with a clear answer it was right in 4 of 16: almost
everything went to a person, which is safe and useless. Now code compares the measurement with the part's
rule and replaces an unsupported reason with that comparison.

**3. The model forgot to look.** In one development case past decisions contradicted each other, but the
model never searched for them, so the check for contradictions had nothing to read and the part was
suggested for acceptance. Evidence that a safety rule depends on is now always collected by code. The
model only chooses what to add.

**4. The drift alarm could not see the light change.** It compared what photos show. Photos that were 40%
darker passed it. I added a second test on sharpness, brightness and contrast.

**5. Defect types needed other features.** The features that find an unusual patch well were poor at
naming the defect: 48% correct on validation screws when a type had to be named. Features from the last
network layer gave 80%.
On the final test the suggestion was right for about half of the flagged screws, so the person still
checks it.

**6. A perfect score was a warning.** The full agent chose the right action in all 86 cases, three times.
So I added one more comparison: the same rules in code, without any language model. It also scored 100%.
The test measures whether the system follows my rubric, and the rules do that alone. The language model
on its own was right in 83% of the cases. It earns its place with the searches and the cited draft, and it
should not have the last word on the action.

**7. The laptop was part of the system.** Windows slows down programs that run in the background. A model
reply took 26 seconds instead of under 2, runs hit their time limit, and the system escalated as designed.
Timing results only mean something when the machine runs at full speed.

**8. "It works here" was not enough.** Running the container and a clean copy of the repository showed
problems that every test on my laptop had missed. Recorded runs were looked up by the hash of a PNG file,
and Linux compresses PNG differently, so the hosted demo would have shown none. The container needed 3 GiB,
more than the 2 GiB I had planned. A rebuilt model got another release number, because the export had stored
file paths. Signing out ended on an error page. All four are fixed.

## How I know what works

- The test photos were scored once. A ledger file records it.
- The agent is compared with a single prompt, with prompt and search, and with itself without the
  verifier, three times each.
- CI replays the recorded model replies and fails when the results get worse.
- Each table in the documents is written by a program from the report files.

The results are in [EVALUATION.md](EVALUATION.md) and the open problems in [LIMITS.md](LIMITS.md).

## What I would do next

1. Collect validation and calibration photos from several sources, and a new test set.
2. Compare my features with a WideResNet on screws, on that new data.
3. Let a qualified inspector review the rules, the test cases and the expected answers.
4. Keep login limits and sessions in the database, so that more than one server can run.
