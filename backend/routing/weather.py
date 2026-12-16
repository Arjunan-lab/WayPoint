"""Batched forecast series, keyed by location and UTC hour."""

import math
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from urllib.parse import urlencode

from django.conf import settings
from django.core.cache import cache
from rest_framework.exceptions import ValidationError

from .providers import ServiceError, get_json


def location(x, y):
    return round(x, 4), round(y, 4)


def storm(x, y, h):
    """An explicitly fictional, repeatable storm crossing the sample highways."""

    def cell(cx, cy, width, height, tilt=0):
        return math.exp(
            -(((x - cx + tilt * (y - cy)) / width) ** 2) - ((y - cy) / height) ** 2
        )

    t = h % 24
    front = cell(-85.85 + 0.31 * t, 42.48 - 0.26 * t, 0.59, 0.53, 0.48) + 0.56 * cell(
        -85.4 + 0.28 * t, 42.95 - 0.27 * t, 0.78, 0.61, 0.4
    )
    south = cell(-85.45 + 0.23 * t, 39.03 + 0.148 * t, 0.95, 0.52, -0.6)
    east = cell(-82.15 + 0.13 * t, 41.66 + 0.12 * t, 0.83, 0.69, 0.63)
    gust = cell(-83.68 + 0.06 * t, 39.55 + 0.18 * t, 0.71, 0.53, 0.4) * math.exp(
        -(((t - 7.1) / 1.32) ** 2)
    )
    far = cell(-89.1 + 0.46 * t, 40.8 + 0.33 * math.sin(t), 0.9, 0.49, 0.8) * math.exp(
        -(((t - 16) / 5) ** 2)
    )
    ripple = 1 + 0.08 * math.sin(13 * y + 2 * x + t) * math.sin(6 * x - 8 * y)
    wind = (
        12
        + 3 * math.cos(2 * y + 3 * x + t / 3)
        + ripple * max(33 * front, 39 * gust, 20 * east, 32 * far, 21 * south)
    )
    rain = ripple * max(0.32 * front, 0.42 * south, 0.62 * east, 0.4 * far, 0.14 * gust)
    snow = cell(-87 + t * 0.14, 43.32 - 0.065 * t, 1.24, 0.44, 0.5) * 1.35
    return round(wind, 2), round(rain, 4), round(snow, 4)


def batch_params(coords):
    return {
        "latitude": ",".join(str(y) for x, y in coords),
        "longitude": ",".join(str(x) for x, y in coords),
        "hourly": "wind_speed_10m,rain,showers,snowfall",
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
        "timezone": "GMT",
        "timeformat": "unixtime",
    }


def fetch_batch(coords, start, hours):
    params = dict(batch_params(coords), forecast_days=7)
    data = get_json(settings.WEATHER_URL, params, "Open-Meteo", timeout=25)
    rows = data if isinstance(data, list) else [data]
    if len(rows) != len(coords):
        raise ServiceError("Weather coverage was incomplete. Please retry.")
    return parse_hours(coords, [row.get("hourly", {}) for row in rows], start, hours)


FIELDS = ("time", "wind_speed_10m", "rain", "showers", "snowfall")


def parse_hours(coords, rows, start, hours):
    result = {}
    for coord, h in zip(coords, rows, strict=True):
        readings = {}
        for timestamp, wind, rain, showers, snow in zip(
            *(h.get(k, []) for k in FIELDS),
            strict=False,
        ):
            if None not in (wind, rain, showers, snow):
                readings[timestamp] = (wind, round(rain + showers, 6), snow)
        result[coord] = [readings.get(start + i * 3600) for i in range(hours)]
    return result


def browser_queries(coords, start, hours=53):
    """Request just the scoring window. Never expose a configured provider or key."""

    def hour(t):
        return datetime.fromtimestamp(t, UTC).strftime("%Y-%m-%dT%H:00")

    return [
        urlencode(
            dict(
                batch_params(coords[i : i + 40]),
                start_hour=hour(start),
                end_hour=hour(start + (hours - 1) * 3600),
            )
        )
        for i in range(0, len(coords), 40)
    ]


def browser_forecasts(coords, start, data, hours=53):
    # Recompute the ordered coordinates and time window. These readings are private
    # to this calculation and must never populate the shared provider cache.
    if data.get("queries") != browser_queries(coords, start, hours):
        raise ValidationError(
            {"detail": "The route or departure changed. Replan this trip."}
        )
    rows = data.get("rows")
    timestamps = [start + i * 3600 for i in range(hours)]
    invalid = {"detail": "Incomplete forecast. Please refresh the trip."}
    if not isinstance(rows, list) or len(rows) != len(coords):
        raise ValidationError(invalid)
    for row in rows:
        if not isinstance(row, dict) or row.get("time") != timestamps:
            raise ValidationError(invalid)
        for field in FIELDS[1:]:
            values = row.get(field)
            if (
                not isinstance(values, list)
                or len(values) != hours
                or any(
                    v is not None
                    and (type(v) not in (int, float) or not 0 <= v <= 10000)
                    for v in values
                )
            ):
                raise ValidationError(invalid)
    result = parse_hours(coords, rows, start, hours)
    if not any(any(s) for s in result.values()):
        raise ServiceError("No hourly forecast covers this departure.")
    return result


def forecasts(locations, start, hours=53):
    unique = sorted(set(locations))
    keys = {p: f"wx:{start}:{hours}:{p[0]}:{p[1]}" for p in unique}
    cached = cache.get_many(keys.values())
    found = {p: cached[k] for p, k in keys.items() if k in cached}
    missing = [p for p in unique if p not in found]
    chunks = [missing[i : i + 40] for i in range(0, len(missing), 40)]
    errors = []
    with ThreadPoolExecutor(max_workers=3) as pool:
        requests = [pool.submit(fetch_batch, chunk, start, hours) for chunk in chunks]
        for future in requests:
            try:
                batch = future.result()
            except ServiceError as e:
                errors.append(e)
                continue
            found.update(batch)
            cache.set_many(
                {keys[p]: series for p, series in batch.items() if any(series)}, 900
            )
    if not any(any(s) for s in found.values()):
        raise (
            errors[0]
            if errors
            else ServiceError("No hourly forecast covers this departure.")
        )
    return found


def interpolate(series, h):
    if not series or h < 0 or h > len(series) - 1:
        return None
    left = math.floor(h)
    right = math.ceil(h)
    a, b = series[left], series[right]
    if a is None or b is None:
        return None
    # Instantaneous wind. Precipitation is the total over the preceding hour.
    return (round(a[0] + (b[0] - a[0]) * (h - left), 6), b[1], b[2])


def corridor(paths, demo):
    coords = [p for path in paths for p in path["nodes"]]
    xs, ys = zip(*(p[:2] for p in coords), strict=True)
    dx, dy = max(xs) - min(xs), max(ys) - min(ys)
    padding = max(0.06, min(1.5, max(dx, dy) * 0.2))
    west, east = min(xs) - padding, max(xs) + padding
    south, north = min(ys) - padding, max(ys) + padding
    cols, rows = (64, 34) if demo else ((10, 6) if dx > dy else (6, 10))
    points = [
        location(
            west + (east - west) * i / (cols - 1),
            north - (north - south) * j / (rows - 1),
        )
        for j in range(rows)
        for i in range(cols)
    ]
    return dict(bounds=[west, south, east, north], cols=cols, rows=rows), points
