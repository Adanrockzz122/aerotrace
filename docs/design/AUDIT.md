# Interface audit

State of the interface on 23 December 2026, before the redesign. Every page and state was captured at 390,
768, 1440 and 1920 px in light and dark mode (17 states, 136 screenshots, `frontend/scripts/shots.mjs`)
and judged as if it were up for rejection. Most serious first.

## Would stop a visitor

1. **The front door is a locked door.** `/` is a sign-in form with two lines of text. Someone with a link and
   no password learns nothing and can do nothing.
2. **The product hides its best idea.** The marked photo, the draft and the source belong together. Today the
   source opens in a drawer that covers the report, so the claim and its proof are never seen side by side.
3. **On a case page the decision is about 2,000 px below the photo** at 1440 px, and further on a phone. The one
   thing the reader must do is the last thing on the page.
4. **The case page shows the process before the result.** Eleven log steps come before the draft. A reviewer wants
   the answer first and the log only when in doubt.

## Weakens trust

5. **A missing photo looks broken.** When the stored file is gone, the browser's torn-image icon and its alt text
   appear in the frame, with the wrong sentence below: "the photo was not scored".
6. **Results come without a conclusion.** The Quality lab opens with a table of six columns. That screws are weak is
   visible only to someone who knows what AUROC means.
7. **A case that does not exist** gives a red bar with "Try again", which can never help. 403 and 404 have no page.
   An unknown address silently jumps to Inspect.
8. **Raw internal words reach the reader:** "find similar cases: 3 new item(s)", "review, overridden".

## Looks like a component library

9. **Everything is a box in a box.** Each block has the same border, the same 15 px title and the same bar below it.
   Nothing is more important than anything else.
10. **One size of text.** Titles are 22 px, everything else 13 to 15 px. At 1920 px the page is a small grey island.
11. **Colour has no rules.** Orange means "needs investigation", "screw", "chart series 2" and "logo crosshair". Status
    colours lose their meaning.
12. **Dark mode is an inversion** with a blue cast. The photo, which should be the brightest thing, competes with the
    panels around it.
13. **Browser defaults show through:** checkboxes, range slider, select arrows, disclosure triangles, tooltips and the
    clear button of the search field.
14. **The seven-cell strip on a case** gives "Opened by" the same weight as the p-value.

## Hard to use

15. **Tables on a phone** cut off after the third column, wrap "MN-1042" over two lines and hide the decision.
16. **On a phone, Inspect asks for a photo before it shows the samples,** so the easy path is below the fold.
17. **Twelve equal sample tiles.** Nothing says which one to try first or what each will show.
18. **Quality tabs are cut off at 390 px** without a sign that there is more.
19. **Touch targets are 36 px,** checkboxes 16 px, citation buttons about 22 px.
20. **No way to choose the theme,** no page titles (every tab is called "AeroTrace"), no icon, no preview when shared.
21. **Shortcuts exist but nobody can find them.** The search text on Cases is lost on reload and when sharing a link.

## Motion

22. **There is none, apart from pulsing loaders.** New agent steps jump in, the drawer snaps, the outline is simply
    there. Nothing links a click to its result.

## Worth keeping

- Plain, exact wording and visible limits.
- The colour scale of the heatmap: ordered in lightness and the same on every image.
- Keyboard use, focus rings, table regions that scroll with the arrow keys, labels on every field.
- No preselected decision, and a required reason for an override.
