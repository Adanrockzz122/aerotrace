# Resume notes

All numbers come from `reports/`. Use them together with their limits.

## Three bullets

- Built AeroTrace, an inspection assistant for metal parts: my own PatchCore anomaly detector on DINOv2
  features, a LangGraph agent with MCP tools, cited drafts, a claim checker, human sign-off and a
  hash-chained audit log, running fully on a laptop with a 4-billion-parameter model.
- Matched the public anomalib library on metal nuts (image AUROC 1.000) and reported openly where it fell short on
  screws (0.823 against 0.962) on a test set scored once. Added a conformal false-alarm target, a photo check and a
  drift alarm.
- Compared four agent designs on 86 cases, three runs each: rules in code raised the share of correct actions
  from 83% to 100% and removed about 7 wrong accepts per run. A CI gate replays recorded model
  outputs and blocks changes that make results worse.

## LinkedIn post

> An AI that says "defective, 97%" does not help an inspector much. So I built AeroTrace: it marks unusual
> areas on a metal part, looks up the rules and past cases, and writes a draft with a source behind
> each claim. A person makes every decision.
>
> What I learned:
> • My detector looked great on validation (0.974 on screws) and dropped to 0.823 on the final test. I
> kept that result and wrote down why.
> • The language model alone chose the right action in 83% of 86 test cases. With checks in plain code it was
> 100%. But plain code without the model also reached 100%, so the model should write and search, not decide.
>
> It is a portfolio project on public photos with invented rules, not a certified tool.

## 60-second pitch

"Inspectors look for rare defects, look up what is allowed and write down why they decided. AeroTrace
helps with all three. A detector that has only seen good parts marks what looks unusual, with a false-alarm
target I can measure. If a photo needs attention, an agent running on my own laptop looks up the part's rules, past
cases and public FAA and NASA documents, and drafts a report with sources. Code then checks every claim and has the last
word on safety, and a person signs.

The part I am most proud of is the measuring. I scored the final test once. Nuts were as good as the
public library, screws were clearly worse, and I can explain why. I also found that my agent's perfect
score came from the rules, not from the model. That told me what the model is good for: finding and
writing, not deciding."

## If someone asks

- **Is it certified or used in production?** No. Public photos, invented rules, no real users.
- **Who labelled the cases?** A program that applies a written rubric. No inspector has reviewed them.
- **How was it built?** Answer truthfully, including which tools you used. Be ready to explain any file:
  `docs/INTERVIEW_GUIDE.md` and `docs/LEARN.md` prepare you for that.
