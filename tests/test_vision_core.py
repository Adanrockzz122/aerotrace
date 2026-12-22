"""Checks of the vision maths on small synthetic inputs. No model files needed."""

import cv2
import numpy as np
import pytest

from aerotrace.vision import defect_type, quality
from aerotrace.vision.metrics import (
    aupro,
    auroc,
    best_f1_threshold,
    recall_at_false_alarm_rate,
    wilson_interval,
)
from aerotrace.vision.patchcore import (
    l2_normalise,
    nearest_distances,
    neighbourhood_average,
    score_patches,
)
from aerotrace.vision.regions import find_regions, make_mask

rng = np.random.default_rng(0)


def test_nearest_distance_matches_brute_force() -> None:
    queries = l2_normalise(rng.normal(size=(50, 16)))
    bank = l2_normalise(rng.normal(size=(200, 16)))
    expected = np.linalg.norm(queries[:, None] - bank[None], axis=2).min(axis=1)
    np.testing.assert_allclose(nearest_distances(queries, bank, block=7), expected, atol=1e-5)


def test_known_patches_score_zero_and_a_strange_patch_is_located() -> None:
    bank = l2_normalise(rng.normal(size=(100, 16)))
    patches = bank[:16].copy()
    assert score_patches(patches, bank, 4, 0.0).image_score == pytest.approx(0, abs=1e-3)
    patches[6] = -bank[6]
    result = score_patches(patches, bank, 4, 0.0)
    assert result.image_score > 0.5
    assert np.unravel_index(result.patch_map.argmax(), (4, 4)) == (1, 2)


def test_neighbourhood_average_uses_three_by_three_mean() -> None:
    patches = rng.normal(size=(25, 6)).astype(np.float32)
    averaged = neighbourhood_average(patches, 5).reshape(5, 5, 6)
    expected = patches.reshape(5, 5, 6)[1:4, 1:4].mean(axis=(0, 1))
    np.testing.assert_allclose(averaged[2, 2], expected, atol=1e-5)


def test_auroc_handles_perfect_random_and_tied_scores() -> None:
    assert auroc(np.array([1.0, 2.0]), np.array([3.0, 4.0])) == 1.0
    assert auroc(np.array([1.0, 1.0]), np.array([1.0, 1.0])) == 0.5
    assert auroc(np.array([1.0, 3.0]), np.array([2.0])) == 0.5


def test_auroc_agrees_with_scikit_learn() -> None:
    sk = pytest.importorskip("sklearn.metrics")
    good, bad = rng.normal(0, 1, 300), rng.normal(1, 1, 200)
    truth = np.r_[np.zeros(300), np.ones(200)]
    assert auroc(good, bad) == pytest.approx(sk.roc_auc_score(truth, np.r_[good, bad]))


def test_recall_never_exceeds_the_allowed_false_alarms() -> None:
    good = np.arange(100.0)
    assert recall_at_false_alarm_rate(good, np.array([94.5, 93.5]), 0.05) == 0.5


def test_aupro_is_one_for_a_perfect_map_and_low_for_an_inverted_one() -> None:
    mask = np.zeros((64, 64), bool)
    mask[10:20, 10:20] = True
    perfect = mask.astype(np.float32) + rng.random((64, 64)) * 0.1
    assert aupro([perfect], [mask]) == pytest.approx(1.0, abs=0.01)
    assert aupro([-perfect], [mask]) < 0.05


def test_best_threshold_separates_two_levels() -> None:
    mask = np.zeros((32, 32), bool)
    mask[:8] = True
    assert 0.2 < best_f1_threshold([np.where(mask, 0.9, 0.2)], [mask]) <= 0.9


def test_wilson_interval_contains_the_proportion_and_is_never_empty() -> None:
    low, high = wilson_interval(0, 20)
    assert low == 0
    assert 0.1 < high < 0.2


def test_regions_are_measured_in_pixels_and_sorted_by_strength() -> None:
    heat = np.zeros((200, 200), np.float32)
    heat[20:40, 30:80] = 0.6
    heat[100:120, 100:110] = 0.9
    heat[5, 5] = 1.0  # one pixel: noise, dropped
    regions = find_regions(heat, make_mask(heat, 0.5))
    assert [r.id for r in regions] == [1, 2]
    assert regions[0].area_px == 200
    assert regions[1].length_px == pytest.approx(50, abs=1)
    assert regions[1].breadth_px == pytest.approx(20, abs=1)


def _photo() -> np.ndarray:
    grey = rng.integers(60, 180, (64, 64), dtype=np.uint8)
    return cv2.cvtColor(
        cv2.resize(grey, (512, 512), interpolation=cv2.INTER_NEAREST), cv2.COLOR_GRAY2RGB
    )


def test_quality_gate_rejects_blur_darkness_glare_and_the_wrong_subject() -> None:
    photo = _photo()
    limits = quality.learn_limits([quality.measure(photo)], [0.1])
    assert quality.assess(photo, 0.1, limits).usable
    blurred = cv2.GaussianBlur(photo, (0, 0), 8)
    assert "blurred" in quality.assess(blurred, 0.1, limits).problems[0]
    assert "Too dark." in quality.assess((photo * 0.2).astype(np.uint8), 0.1, limits).problems
    glare = np.clip(photo.astype(int) + 150, 0, 255).astype(np.uint8)
    assert any("Overexposed" in p for p in quality.assess(glare, 0.1, limits).problems)
    assert any("selected part" in p for p in quality.assess(photo, 0.9, limits).problems)


def test_quality_gate_checks_size_and_shape() -> None:
    assert "Resolution" in quality.check_format(np.zeros((100, 100, 3), np.uint8))[0]
    assert "shape" in quality.check_format(np.zeros((300, 900, 3), np.uint8))[0]


def test_defect_type_returns_the_nearest_type_or_unknown() -> None:
    a, b, c = np.eye(8)[0], np.eye(8)[1], np.eye(8)[2]
    vectors = np.stack([a, a + 0.05 * c, b, b + 0.05 * c]).astype(np.float32)
    prototypes, names, centre = defect_type.make_prototypes(
        vectors, ["dent", "dent", "nick", "nick"]
    )
    assert defect_type.classify(a, prototypes, names, centre, 0.5).label == "dent"
    strange = defect_type.classify(np.eye(8)[7], prototypes, names, centre, 0.9)
    assert strange.label == "unknown"
    assert strange.runner_up in names
