# Two-minute demo

**Before:** start the app, sign in as `inspector`, open the Inspect page. If the model runs live, inspect
one photo first so that it is loaded.

| Time | Do | Say |
|---|---|---|
| 0:00 | Inspect page | "AeroTrace helps an inspector examine a metal part. It finds the defect, collects the evidence and writes a draft. A person decides." |
| 0:15 | Choose **Scratched nut**, start | "The model has only seen good nuts. It marks what looks different from them." |
| 0:30 | Point to the heatmap and the p-value | "This is not a confidence score. It says how rare such a result is among good parts. The false-alarm rate is set in advance and measured on photos the model never saw." |
| 0:50 | Follow the investigation steps | "A local language model picks the searches. It has a limit on steps, time and tokens. None of its tools can approve a part." |
| 1:10 | Open a citation | "Every claim links to its source. A checker removes claims that the source does not support." |
| 1:25 | Choose an action, sign | "I decide. If I disagree with the draft, I must give a reason." |
| 1:35 | Open the case for **Scratched prototype nut** | "This part has no rule on file. The system does not make one up. It escalates." |
| 1:45 | Quality lab | "These are the measured results, including where it fails. A change that makes them worse is blocked in CI." |
| 1:55 | Audit | "And this record cannot be edited without it showing." |

**If asked "is it certified?"** No. It is a portfolio project on public photos, and the acceptance
limits are invented for the demo.

**If the live model is slow:** open a finished case from the Cases page and continue from 0:50.
