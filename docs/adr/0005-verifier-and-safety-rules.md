# ADR 5: Code checks the model's draft and can only make it more cautious

**Status:** accepted

**Context.** A small local model writes fluent text and sometimes gets a rule, a number or a source wrong.

**Decision.**
- The model plans the search and writes the draft. Arithmetic and comparison with limits happen in code.
- Each claim must cite evidence that exists. Its numbers must appear in that evidence. A small entailment model plus word overlap must agree that the evidence supports it.
- Failed claims go back to the model once. What still fails is removed and shown to the reviewer.
- Safety rules look at the evidence, not at the prose: no rule on file, rules that disagree, a failed tool, an unknown defect or a mismatch with the rule all turn the action into `escalate`. No rule can turn `escalate` into anything else.

**What went wrong first.** An unsupported *reason* also used to force an escalation. On development cases the model chose the right action every time, but 12 of 16 ordinary parts were escalated because of how the reason was worded. The action is already compared with the rule by code, so the wording adds no safety. An unsupported reason is now removed and replaced by the rule comparison.

**Alternatives.** A second language model as the checker was rejected for the live path: it doubles the waiting time and can share the first model's mistakes. It is used offline as a judge.

**Consequences.** When the model is wrong the usual result is an unnecessary escalation, not a wrong approval. The evaluation measures that cost.
