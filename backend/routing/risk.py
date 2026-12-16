"""Weather policy. Coordinates, geometry and provider choices are deliberately absent."""

from enum import IntEnum


class Risk(IntEnum):
    UNKNOWN = -1
    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4


# Each band has identical results for every possible cargo weight inside it.
BANDS = (0, 30001, 40001)
OFFSETS = (0, 15, 30, 60, 90, 120)


def band(load):
    return int(load > 30000) + int(load > 40000)


def classify(weather, load):
    """Wind in mph, liquid and snow depth in inches per hour."""
    if weather is None:
        return Risk.UNKNOWN, "Missing forecast"
    wind, rain, snow = weather
    w = sum(wind >= v for v in (25, 35, 45, 55))
    reason = "Wind"
    if 45 <= wind < 55 and load > 30000:
        w, reason = 4, "Wind ≥45 mph with cargo over 30,000 lb"
    elif 35 <= wind < 45 and load > 40000:
        w, reason = 3, "Wind ≥35 mph with cargo over 40,000 lb"
    # Shared interior endpoints go to the higher class. Top limits are inclusive.
    r = sum(rain >= v for v in (0.1, 0.25, 0.5)) + (rain > 1.0)
    s = sum(snow >= v for v in (0.5, 1.0, 2.0)) + (snow > 3.0)
    value = max(w, r, s)
    causes = [name for n, name in [(w, reason), (r, "Rain"), (s, "Snow")] if n == value]
    return Risk(value), " · ".join(
        causes
    ) if value else "All readings below moderate thresholds"


def assess(points, weather, load):
    """Nearest checkpoint owns each half of the surrounding road intervals."""
    miles = [0.0] * 5
    unknown = 0.0
    levels, causes = [], []
    for point, wx in zip(points, weather, strict=True):
        level, reason = classify(wx, load)
        levels.append(int(level))
        causes.append(reason)
        if level == Risk.UNKNOWN:
            unknown += point["span"]
        else:
            miles[level] += point["span"]
    complete = Risk.UNKNOWN not in levels
    avg = (
        sum((i + 1) * m for i, m in enumerate(miles)) / sum(miles) if complete else None
    )
    return dict(
        miles=[round(m, 6) for m in miles],
        unknown=round(unknown, 6),
        average=round(avg, 9) if avg is not None else None,
        levels=levels,
        reasons=causes,
        peak=max(levels),
        eligible=complete and Risk.NO_TRAVEL not in levels,
    )


def ranking(score, seconds):
    return score["miles"][3], score["miles"][2], score["average"], seconds


def decision(paths, scores):
    viable = [i for i, s in enumerate(scores) if s["eligible"]]

    def key(i):
        return ranking(scores[i], paths[i]["seconds"])

    winner = min(viable, key=key, default=None)
    factors = (
        "fewer severe miles",
        "fewer high-risk miles",
        "lower average risk",
        "shorter driving time",
    )
    reasons = []
    for i, s in enumerate(scores):
        if not s["eligible"]:
            issues = []
            if 4 in s["levels"]:
                issues.append("No Travel conditions")
            if -1 in s["levels"]:
                issues.append("missing forecast data")
            reasons.append("Excluded due to " + " and ".join(issues) + ".")
        elif i == winner:
            reasons.append(
                "Only eligible option."
                if len(viable) == 1
                else "First in the weather and time ranking."
            )
        else:
            reason = next(
                (
                    factor
                    for a, b, factor in zip(key(winner), key(i), factors, strict=True)
                    if a < b
                ),
                None,
            )
            reasons.append(
                f"Route {paths[winner]['id']} has {reason}."
                if reason
                else "Equal ranking. Provider order breaks the tie."
            )
    return {"winner": winner, "reasons": reasons}
