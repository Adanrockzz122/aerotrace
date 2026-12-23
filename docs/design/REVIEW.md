# Design review

Three rounds on 23 December 2026. Each looked at 23 states of the public pages and the app. Rounds 1 and 2 covered part of
the sizes, round 3 all of them: 390, 768, 1440 and 1920 px in light and dark, 184 screenshots
(`frontend/scripts/shots.mjs`). The starting point is in [AUDIT.md](AUDIT.md).

The scores are the builder's own, given while looking for reasons to reject. **No outside designer or user has tested the
pages.**

## Before and after

| | |
|---|---|
| What a visitor sees first | ![](images/first-visit.webp) |
| A flagged case | ![](images/case-flagged.webp) |
| Choosing a photo | ![](images/inspect-chosen.webp) |
| Cases | ![](images/cases.webp) |
| Overview | ![](images/overview.webp) |
| Quality lab, agent | ![](images/quality-agent.webp) |
| Audit | ![](images/audit.webp) |
| A case on a phone | ![](images/case-phone.webp) |

## What each round changed

**Round 1**
- Region numbers floated beside the marked area. They now sit on its outline.
- The Audit list repeated model and prompt versions in every row. It now shows only what a reader asks for first.
- Charts gave every system the same colour. The system in use is now blue, the comparisons grey.
- Sources and explanations faded in when the page loaded. They now move only when the visitor changes them.
- The reason field said "optional" where it was required.
- The demo player was 20 px too wide on a 320 px screen.

**Round 2**
- The case list was 106 px too wide on tablets. Below 1024 px it is now a list with photos.
- A server fault said "The request was not valid". It now says that the server had a problem and nothing was changed.
- The printed report had dates without a year, and did not say which sources were read but not cited.
- Typing a search and changing tab at once carried the search to the other list.
- Typing fast in the command palette and pressing Enter could open the previous match.

**Round 3**
- Overview figures filled half a phone screen. They are now three short rows.
- Intervals in tables broke over three lines on a phone. Headings touched their line when they wrapped.
- The model name was set in the mono typeface, where "3.5:4b" read as "3. 5: 4b".

The switch was checked frame by frame at 40, 80, 120, 170, 220, 300 and 420 ms: it widens while pressed, stretches on the
way and settles.

## Scores after round 3

| Page | Clarity | Hierarchy | Craft | Originality | Motion | Accessibility | Trust | Main reason |
|---|---|---|---|---|---|---|---|---|
| Homepage | 9 | 9 | 9 | 9 | 9 | 9 | 10 | The dragged photo explains the product, and weak results get a headline |
| Demo | 9 | 9 | 9 | 9 | 9 | 9 | 10 | The visitor decides before the system shows its answer |
| Case | 9 | 9 | 9 | 9 | 9 | 9 | 9 | Photo, answer and decision fit on the first screen |
| Inspect | 9 | 9 | 9 | 8 | 9 | 9 | 9 | Clear and quick, but a photo picker is a known pattern |
| Cases | 9 | 9 | 9 | 8 | 9 | 9 | 9 | Photos make rows easy to find; it is still a list |
| Overview | 9 | 9 | 9 | 8 | 9 | 9 | 9 | The title is the answer; the charts are ordinary |
| Quality lab | 9 | 9 | 9 | 8 | 9 | 9 | 10 | Conclusion first; wide tables still scroll sideways on a phone |
| Audit | 9 | 8 | 9 | 8 | 9 | 9 | 10 | Plain words; a long log has little hierarchy to give |
| Sign in | 9 | 9 | 9 | 9 | 9 | 9 | 9 | Says what is behind it and offers the demo |

The scores of 8 stay. Those pages are tools for repeated work, and an unusual form would make them slower to use.

## "Could this belong to any other AI product?"

The homepage, demo, case and sign-in pages could not: each is built around the inspected part. Each page also lost something:
the uppercase labels and icon cards never came in, the case page lost its seven-cell strip, Cases its "None" entries, Overview
two tiles, Audit its version numbers, Sign in its panel.

## Measured

| Check | Homepage | Demo |
|---|---|---|
| Lighthouse performance, mobile | 98 | 97 |
| Accessibility | 100 | 100 |
| Best practices | 96 | 96 |
| SEO | 100 | 100 |
| Largest contentful paint | 2.4 s | 2.5 s |
| Cumulative layout shift | 0 | 0 |
| Total blocking time | 0 ms | 20 ms |

Lighthouse 12, simulated phone and slow 4G, static build served by `scripts/serve-site.mjs` on the laptop. One run each:
earlier runs of nearly the same build gave 97 and 2.6 s for the demo, so expect small differences. Best practices misses 100 because the heatmap
is stored at half size. It is a smooth image, and the smaller file loads sooner.

## Still weak

- Not tested on a real phone, with a real screen reader, or in Safari and Firefox. Only Chromium was used.
- The demo's largest image arrives right at the 2.5 s goal, not under it.
- Recorded drafts cite no handbook passage. The pages say so, but it makes the search look less useful than it is.
- Finding text written by the system is dense and technical. The prompts are frozen, so the wording stays.
