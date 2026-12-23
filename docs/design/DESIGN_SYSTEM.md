# Design system

**Idea: the inspection is the visual.** Part photos, the heatmap, the outline and the line from a claim to its
source carry the brand. Nothing is added as decoration. All values live in `frontend/src/index.css`.

## Principles

1. **Answer first.** What was found, what is asked of you, then the proof, then the process.
2. **Proof beside the claim.** A source opens next to its sentence, never on top of it.
3. **Rank by size, weight and space.** A box is used only for things you can press or a source you opened.
4. **Say the exact thing.** "Record decision: reject", not "Submit". Weak results get the same size as good ones.
5. **Movement explains.** If it does not explain a change, confirm an action or guide the eye, it goes.

## Colour

Neutral granite greys and one accent: the blue used to mark where two surfaces touch. Here it marks where a
claim touches its source, and everything you can press.

| Token | Light | Dark | Use |
|---|---|---|---|
| `page` / `sheet` / `sunk` | `#f2f3f1` `#fcfcfb` `#e7e9e6` | `#101213` `#191c1d` `#090b0b` | page, controls and opened sources, bands |
| `ink` / `ink-2` | `#15191a` `#4c5557` | `#e8ebe9` `#a6afaf` | text, supporting text |
| `rule` / `rule-strong` | `#d3d7d4` `#7b8587` | `#2c3132` `#6f7a7b` | dividers, edges of controls |
| `accent` | `#1546b8` | `#93b7ff` | actions, selection, source marks |
| `ok` / `flag` / `stop` | `#1c6442` `#844400` `#a3202a` | `#82cda3` `#efb468` `#ff9c96` | inspection meaning only |

- Dark mode has its own values: darker surroundings so the photo stays the brightest thing, a lighter and
  less saturated accent, and status colours that keep their order of urgency.
- Every text pair is at least 5.7:1, every control edge at least 3.4:1 against the page.
- Green, amber and red always come with an icon and a word. Charts use the accent and a neutral grey, and the
  grey line is also dashed.

## Type

- **Archivo** (variable, 100 to 115% width) for everything. Headings are set wider and tighter, which gives them the
  look of engraved labels without capitals. Figures use tabular numerals.
- **B612 Mono**, drawn for aircraft cockpit displays, for part numbers, versions, hashes and source marks, where
  0 and O must not be confused.
- Sizes: 13, 15, 17, 20, 24, 32, then display 28 to 44 and hero 34 to 68 (fluid).
- Both are self-hosted under the SIL Open Font License and cut to Latin (43 KB together). To rebuild them, take the
  files from `@fontsource-variable/archivo` and `@fontsource/b612-mono` 5.3.1, limit Archivo to weight 400 to 700 and
  width 100 to 115 with `fontTools.varLib.instancer`, and subset with `pyftsubset`.

## Space, shape, depth

- Spacing uses steps of 4 px. Sections are 96 or 128 px apart, groups 32 to 56, lines inside a group 4 to 16.
- **Shape has a rule:** what you press has 4 px corners, what you read has square corners, what you move is round.
- **Depth has a rule:** only things that float above the page (dialogs, messages, chart readouts) have a shadow.

## Icons

One set in `ui/icons.tsx`: 16 unit grid, 1.5 unit line. An icon never stands alone unless it has a label for screen
readers.

## Motion

| Token | Value | Use |
|---|---|---|
| `--press` | 120 ms | press, hover |
| `--change` | 220 ms | something appears or changes |
| `--panel` | 360 ms | the line to a source, larger moves |
| `--out` | `cubic-bezier(.2,.7,.2,1)` | arriving |
| `--spring` | one overshoot of 4.6% | the trailing edge of the switch only |

- **Switch:** the knob is one strip cut at both ends. Its leading edge moves in 170 ms, the trailing edge follows with the
  spring, so it stretches, then settles. While pressed it widens by 7 px towards where it will go. It can be dragged, and
  the track colour follows the finger. Only the cut changes, so layout never moves.
- **Tabs:** one indicator moves by `transform`.
- **Buttons:** 0.97 scale on press; working and done states keep the width.
- **Source line:** draws from the claim to the source in 360 ms, then follows both while scrolling.
- **Outline:** draws once, when a result arrives.
- **Decisions** (accept, rework, reject, escalate) change at once, without spring or celebration.
- **Reduced motion:** positions change at once, new content fades in, the outline fades, the demo waits for Play.

## Components

- **PartPhoto:** always square-cornered on a dark plate, with heatmap, outline and pins as layers.
- **ScoreScale:** each good photo is a tick, the limit is dashed, this photo is the thick mark.
- **ClaimSources:** claims, the opened source and the line. Below 900 px the source opens under its claim.
- **DecisionChoices:** nothing chosen in advance.
- **Loading:** grey lines in the place of the content. **Empty:** says what to do next. **Problem:** offers a retry only
  when a retry can help.
- Controls are at least 44 px high. Source marks look smaller but their target reaches 44 px in height.
