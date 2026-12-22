# ADR 2: Own PatchCore on a small DINOv2 network

**Status:** accepted

**Context.** Defect-free photos are easy to collect, defects are rare and varied. A detector trained on known defects would miss new kinds. The model must run on a CPU after deployment.

**Decision.** Write PatchCore (Roth et al., 2022) ourselves: remember patch features of good parts, keep a small covering subset, and score a new patch by its distance to the nearest remembered one. Features come from DINOv2 ViT-S/14, averaged over layers 6, 8, 10 and 12, at 672 px. The image score is the mean of the most unusual patches.

**How the settings were chosen.** On validation photos only (`reports/vision_tuning.json` and `reports/vision_tuning_rotation.json`). 448 px was clearly worse on screws. 896 px gave a small gain that is within noise for so few photos, and costs about twice the time. Screws lie at any angle, but adding rotated copies to the memory bank gave no clear gain: slightly worse with the chosen layers (best image AUROC 0.949 against 0.961), so it was left out.

**Alternatives.** The anomalib PatchCore with a WideResNet-50 is kept as a comparison. Training a detector on defect labels was rejected because it needs many labelled defects.

**Result on the final test.** Metal nuts: as good as anomalib. Screws: clearly worse (image AUROC 0.823 against 0.962), although validation gave 0.974. Validation had only 20 good screws, all from the training folder, so it was too easy. The next version needs validation photos from more than one source, and a new test set to measure it on.

**Consequences.** No training loop, and each score can be traced to a patch. Memory grows with the bank. Each part type needs its own good photos.
