"""Cumulative road miles and elapsed seconds, always [longitude, latitude]."""

from bisect import bisect_left
from itertools import pairwise
from math import ceil, cos, hypot, radians

METRES_PER_MILE = 1609.344


def distance(a, b):
    return 69.093 * hypot((a[0] - b[0]) * cos(radians((a[1] + b[1]) / 2)), a[1] - b[1])


def from_sections(sections):
    """Use provider road distance and duration, never point count, to place ETAs."""
    nodes = []
    miles = seconds = 0.0
    for coords, length, duration in sections:
        if not nodes:
            nodes.append([*coords[0][:2], 0, 0])
        weights = [distance(a, b) for a, b in pairwise(coords)]
        total = sum(weights)
        start_m, start_t = miles, seconds
        miles += length / METRES_PER_MILE
        seconds += duration
        if not total:
            continue
        cumulative = 0
        for xy, weight in zip(coords[1:], weights, strict=True):
            cumulative += weight
            portion = cumulative / total
            nodes.append(
                [
                    *xy[:2],
                    start_m + portion * (miles - start_m),
                    start_t + portion * duration,
                ]
            )
    if len(nodes) < 2 or miles < 0.1 or seconds <= 0:
        raise ValueError("Route too short")
    nodes[-1][2:] = [miles, seconds]
    return nodes


def simplify(nodes, tolerance=0.018):
    """Keep turns and pace changes while reducing the browser payload."""
    keep = {0, len(nodes) - 1}
    stack = [(0, len(nodes) - 1)]
    while stack:
        lo, hi = stack.pop()
        if hi <= lo + 1:
            continue
        a, b = nodes[lo], nodes[hi]
        span = b[2] - a[2]
        if span <= 0:
            continue
        worst = tolerance
        pivot = None
        for i in range(lo + 1, hi):
            p = nodes[i]
            t = (p[2] - a[2]) / span
            estimate = (a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]))
            err = max(
                distance(p, estimate), abs(p[3] - (a[3] + t * (b[3] - a[3]))) / 240
            )
            if err > worst:
                worst, pivot = err, i
        if pivot is not None:
            keep.add(pivot)
            stack.extend([(lo, pivot), (pivot, hi)])
    return [
        [round(x, 6), round(y, 6), round(d, 6), round(t, 3)]
        for x, y, d, t in (nodes[i] for i in sorted(keep))
    ]


def at(nodes, mile):
    i = bisect_left(nodes, mile, key=lambda n: n[2])
    if i == 0 or i >= len(nodes):
        return nodes[0 if i == 0 else -1]
    a, b = nodes[i - 1 : i + 1]
    f = (mile - a[2]) / (b[2] - a[2])
    return [u + (v - u) * f for u, v in zip(a, b, strict=True)]


def checkpoints(nodes, interval):
    end = nodes[-1][2]
    marks = [interval * i for i in range(ceil(end / interval))] + [end]
    result = []
    for i, mile in enumerate(marks):
        x, y, _, eta = at(nodes, mile)
        low = (marks[max(0, i - 1)] + mile) / 2
        high = (marks[min(len(marks) - 1, i + 1)] + mile) / 2
        result.append(
            dict(x=round(x, 5), y=round(y, 5), mile=mile, eta=eta, span=high - low)
        )
    return result


def distinct(first, second):
    scale = first[-1][2]
    # Discard paths that differ only in a tiny local turn or junction.
    threshold = min(1.5, scale * 0.018)
    return any(
        distance(at(first, scale * i / 20), at(second, second[-1][2] * i / 20))
        > threshold
        for i in range(1, 20)
    )
