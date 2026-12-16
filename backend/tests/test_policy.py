import pytest

from routing.geometry import METRES_PER_MILE, checkpoints, from_sections
from routing.risk import assess, band, classify, decision, ranking


@pytest.mark.parametrize(
    "variable,value,expected",
    [
        (0, 24.99, 0),
        (0, 25, 1),
        (0, 34.99, 1),
        (0, 35, 2),
        (0, 44.99, 2),
        (0, 45, 3),
        (0, 54.99, 3),
        (0, 55, 4),
        (1, 0.099, 0),
        (1, 0.1, 1),
        (1, 0.249, 1),
        (1, 0.25, 2),
        (1, 0.499, 2),
        (1, 0.5, 3),
        (1, 1, 3),
        (1, 1.001, 4),
        (2, 0.499, 0),
        (2, 0.5, 1),
        (2, 0.99, 1),
        (2, 1, 2),
        (2, 1.99, 2),
        (2, 2, 3),
        (2, 3, 3),
        (2, 3.01, 4),
    ],
)
def test_weather_boundaries(variable, value, expected):
    data = [0, 0, 0]
    data[variable] = value
    assert classify(data, 0)[0] == expected


@pytest.mark.parametrize(
    "wind,load,expected",
    [
        (45, 30000, 3),
        (45, 30001, 4),
        (54.9, 30001, 4),
        (44.9, 40000, 2),
        (35, 40001, 3),
        (44.9, 40001, 3),
        (55, 0, 4),
        (34.99, 60000, 1),
    ],
)
def test_cargo_edges(wind, load, expected):
    assert classify([wind, 0, 0], load)[0] == expected
    assert band(load) == (0 if load <= 30000 else 1 if load <= 40000 else 2)


def test_maximum_over_axes_and_missing():
    assert classify([25, 1.01, 2], 0) == (4, "Rain")
    assert classify(None, 0)[0] == -1


def path():
    return from_sections(
        [
            ([(-86, 41), (-85, 41)], 10 * METRES_PER_MILE, 900),
            ([(-85, 41), (-84, 41)], 16 * METRES_PER_MILE, 900),
        ]
    )


@pytest.mark.parametrize("spacing,count", [(10, 4), (25, 3), (50, 2)])
def test_checkpoint_timing_and_length(spacing, count):
    points = checkpoints(path(), spacing)
    assert len(points) == count
    assert points[0]["eta"] == 0
    assert points[-1]["eta"] == 1800
    assert points[1]["eta"] == pytest.approx({10: 900, 25: 1743.75, 50: 1800}[spacing])
    assert sum(p["span"] for p in points) == pytest.approx(26)
    assert points[-1]["span"] == pytest.approx({10: 3, 25: 0.5, 50: 13}[spacing])


def test_no_duplicate_endpoint():
    assert len(checkpoints(path(), 13)) == 3


def test_midpoint_weighting():
    s = assess(
        checkpoints(path(), 10), [(0, 0, 0), (25, 0, 0), (35, 0, 0), (45, 0, 0)], 0
    )
    assert s["miles"] == [5, 10, 8, 3, 0]
    assert s["average"] == pytest.approx((5 + 20 + 24 + 12) / 26)


def score(severe=0, high=0, average=1, blocked=False):
    return dict(
        eligible=not blocked,
        levels=[4 if blocked else 0],
        miles=[0, 0, high, severe, 1 if blocked else 0],
        average=average,
    )


def test_lexicographic_ranking():
    assert ranking(score(0, 90, 3), 6000) < ranking(score(1, 0, 1.1), 2000)
    assert ranking(score(0, 1, 2), 6000) < ranking(score(0, 2, 1.1), 2000)
    assert ranking(score(0, 0, 1.1), 6000) < ranking(score(0, 0, 1.2), 2000)
    assert ranking(score(), 3000) < ranking(score(), 3001)


def test_incomplete_and_blocked_excluded():
    routes = [dict(id="A", seconds=1), dict(id="B", seconds=2), dict(id="C", seconds=3)]
    incomplete = assess(checkpoints(path(), 50), [None, (3, 0, 0)], 0)
    blocked = score(blocked=True)
    assert not incomplete["eligible"] and incomplete["average"] is None
    assert decision(routes, [blocked, incomplete, score(1)])["winner"] == 2
    assert decision(routes, [incomplete, blocked, blocked])["winner"] is None
