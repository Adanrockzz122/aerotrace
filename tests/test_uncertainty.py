import math

import numpy as np
import pytest

from aerotrace.uncertainty.conformal import p_value, smallest_alpha, threshold
from aerotrace.uncertainty.drift import detect_drift, detect_photo_drift
from aerotrace.uncertainty.routing import Route, choose_route


def test_p_value_and_threshold_describe_the_same_decision() -> None:
    calibration = np.random.default_rng(0).normal(size=79)
    for alpha in (0.02, 0.05, 0.1, 0.25):
        limit = threshold(calibration, alpha)
        for score in np.linspace(-3, 4, 200):
            assert (score > limit) == (p_value(score, calibration) <= alpha)


def test_too_strict_a_target_flags_nothing_instead_of_pretending() -> None:
    calibration = np.arange(9.0)
    assert smallest_alpha(9) == pytest.approx(0.1)
    assert threshold(calibration, 0.05) == math.inf


def test_false_alarm_rate_is_controlled_on_average() -> None:
    rng = np.random.default_rng(1)
    rates = [
        np.mean([p_value(s, calibration) <= 0.1 for s in rng.normal(size=50)])
        for calibration in rng.normal(size=(400, 60))
    ]
    assert np.mean(rates) <= 0.11


@pytest.mark.parametrize(
    ("usable", "p", "expected"),
    [
        (False, None, Route.UNUSABLE_IMAGE),
        (True, 0.05, Route.NEEDS_INVESTIGATION),
        (True, 0.051, Route.CLEAR_PASS),
    ],
)
def test_routing(usable: bool, p: float | None, expected: Route) -> None:
    assert choose_route(usable, p, alpha=0.05) is expected


def test_drift_is_quiet_on_the_same_source_and_loud_on_a_shift() -> None:
    rng = np.random.default_rng(2)
    reference = rng.normal(size=(60, 32))
    assert not detect_drift(reference, rng.normal(size=(20, 32))).drifted
    assert detect_drift(reference, rng.normal(size=(20, 32)) + 0.8).drifted


def test_a_change_of_light_is_noticed_even_when_the_content_looks_the_same() -> None:
    rng = np.random.default_rng(3)
    reference = (
        rng.normal(size=(60, 32)),
        rng.normal([0.3, 120, 40, 0.0], [0.05, 5, 3, 0.01], (60, 4)),
    )
    content = rng.normal(size=(20, 32))
    darker = rng.normal([0.3, 80, 28, 0.0], [0.05, 5, 3, 0.01], (20, 4))
    result = detect_photo_drift(reference, (content, darker))
    assert result.drifted
    assert result.capture.drifted
    assert not result.content.drifted
