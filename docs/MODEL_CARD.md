# Model card: AeroTrace detector

Release `1a871c75e1c3`. The release number is a hash of the settings and the model files, and a rebuild from the
same data gives the same number. The reports name it `bdda8141fe0d`: that was the same network, memory and
settings before file paths were removed from the exported file. The outputs of the two are identical.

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
| Part | Method | Image AUROC (95% CI) | Pixel AUROC | AUPRO | Recall at 5% false alarms (95% CI) |
|---|---|---|---|---|---|
| metal nut | mean image difference | 0.621 (0.510 to 0.734) | 0.620 | 0.250 | 31.1% (18% to 47%) |
| metal nut | whole-image nearest neighbour | 0.919 (0.851 to 0.974) | n/a | n/a | 82.2% (56% to 93%) |
| metal nut | **AeroTrace PatchCore (DINOv2-S)** | 1.000 (1.000 to 1.000) | 0.991 | 0.978 | 100.0% (100% to 100%) |
| metal nut | anomalib PatchCore (WideResNet-50) | 1.000 (1.000 to 1.000) | 0.989 | 0.949 | 100.0% (100% to 100%) |
| screw | mean image difference | 0.481 (0.383 to 0.574) | 0.767 | 0.510 | 5.1% (0% to 15%) |
| screw | whole-image nearest neighbour | 0.837 (0.768 to 0.898) | n/a | n/a | 37.3% (22% to 53%) |
| screw | **AeroTrace PatchCore (DINOv2-S)** | 0.823 (0.750 to 0.889) | 0.981 | 0.902 | 37.3% (10% to 66%) |
| screw | anomalib PatchCore (WideResNet-50) | 0.962 (0.929 to 0.986) | 0.982 | 0.944 | 79.7% (64% to 95%) |
<!-- /table:vision -->

False alarms against the target:

<!-- table:conformal -->
| Part | Target false-alarm rate | Measured | 95% interval | Missed defects |
|---|---|---|---|---|
| metal nut | 2% | 2.1% (1/47) | 0.4% to 11.1% | 0.0% (0/45) |
| metal nut | 5% | 4.3% (2/47) | 1.2% to 14.2% | 0.0% (0/45) |
| metal nut | 10% | 4.3% (2/47) | 1.2% to 14.2% | 0.0% (0/45) |
| metal nut | 15% | 19.1% (9/47) | 10.4% to 32.5% | 0.0% (0/45) |
| metal nut | 20% | 23.4% (11/47) | 13.6% to 37.2% | 0.0% (0/45) |
| screw | 2% | 4.9% (4/81) | 1.9% to 12.0% | 64.4% (38/59) |
| screw | 5% | 19.8% (16/81) | 12.5% to 29.7% | 28.8% (17/59) |
| screw | 10% | 34.6% (28/81) | 25.1% to 45.4% | 17.0% (10/59) |
| screw | 15% | 40.7% (33/81) | 30.7% to 51.6% | 11.9% (7/59) |
| screw | 20% | 45.7% (37/81) | 35.3% to 56.5% | 8.5% (5/59) |
<!-- /table:conformal -->

**Nuts work well on this dataset. Screws do not:** the detector is worse than the public library there
and flagged about four times as many good screws as the 5% target allows. It missed 10 of the 12 screws
with a changed tip.

## Speed

<!-- table:onnx -->
| Precision | File | Median time | 95th percentile | Peak memory | AUROC, nut / screw* |
|---|---|---|---|---|---|
| fp32 | 90.4 MB | 1264 ms | 1549 ms | 946 MB | 1.000 / 0.957 |
| int8 | 26.9 MB | 916 ms | 1150 ms | 603 MB | 1.000 / 0.958 |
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
