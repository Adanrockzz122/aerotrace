# Model card: AeroTrace detector

Release `bdda8141fe0d`. The release number is a hash of the settings and the model files.

## What it is

A PatchCore anomaly detector on DINOv2 ViT-S/14 features at 672 px, exported to ONNX. One memory of good
patches for each part type, a conformal threshold for each, and a small lookup that suggests a defect
type. It was not trained on defects: labelled defects are only used for the type suggestion.

| | |
|---|---|
| Input | One photo and a part number |
| Output | Anomaly score, p-value, heatmap, marked regions, suggested type or "unknown", route |
| Part types | Metal nut, screw |
| Routes | Clear pass, needs investigation, unusable image |

## Intended use

A portfolio demonstration of inspection support, with a person deciding every case.

**Not for:** real acceptance decisions, aircraft parts in service, other part types, other cameras or
light, or measuring real sizes. It is not a certified airworthiness tool.

## Data

MVTec AD, categories metal nut and screw, CC BY-NC-SA 4.0 (non-commercial). The split into fit,
calibration, support, validation and test photos is fixed by file hash in
`evals/manifests/mvtec_splits.csv`. See [DATA_AND_LICENSES.md](DATA_AND_LICENSES.md).

## Results on the final test

The test was scored once, after every setting was fixed (`reports/test_ledger.json`).

<!-- table:vision -->
<!-- /table:vision -->

False alarms against the target:

<!-- table:conformal -->
<!-- /table:conformal -->

**Nuts work well on this dataset. Screws do not:** the detector is worse than the public library there
and flagged about four times as many good screws as the 5% target allows. It missed 10 of the 12 screws
with a changed tip.

## Speed

<!-- table:onnx -->
<!-- /table:onnx -->

\* Validation photos plus the defect-type examples. The released system uses the fp32 file.

## Known failures

- Flipped nuts are sent to a person as unusable photos, not as a defect.
- Small changes at the tip of a screw often pass as good.
- Good screws from a source that calibration did not see are flagged too often.
- The type suggestion can be wrong. The person must compare it with the photo.
- Marked regions are larger than the defect, and their area has no physical scale.

## Watching it

Each photo passes a quality check. A drift test compares recent photos with the calibration photos in
content, light and focus. An alarm means that the false-alarm target can no longer be trusted. The
remedy is new calibration photos and a new release.
