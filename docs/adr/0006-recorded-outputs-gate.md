# ADR 6: The CI gate replays recorded model outputs

**Status:** accepted

**Context.** CI has no GPU, and a live run takes hours. A gate that skips the agent would protect nothing.

**Decision.** The full evaluation runs locally and saves every model reply, search result and entailment score, keyed by a hash of the exact request. CI runs today's code on those recordings, scores the result and fails below the thresholds in `evals/configs/gate.json`.

**Consequences.** Changes to the graph, the verifier, the safety rules, the evidence format or the scoring are tested on every pull request in seconds. A changed prompt no longer matches its recordings, and the gate fails until someone runs the live evaluation again. That is intended: an old answer to a different question is not evidence.
