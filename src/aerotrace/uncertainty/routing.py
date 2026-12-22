"""Where a case goes next. Deliberately simple: three outcomes, no hidden rules."""

from enum import StrEnum


class Route(StrEnum):
    CLEAR_PASS = "clear_pass"  # noqa: S105 - not a password
    NEEDS_INVESTIGATION = "needs_investigation"
    UNUSABLE_IMAGE = "unusable_image"


def choose_route(usable: bool, p_value: float | None, alpha: float) -> Route:
    if not usable or p_value is None:
        return Route.UNUSABLE_IMAGE
    return Route.NEEDS_INVESTIGATION if p_value <= alpha else Route.CLEAR_PASS
