from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs

import pytest
from django.core.cache import cache
from rest_framework.exceptions import ValidationError

from routing import weather
from routing.providers import ServiceError


def hourly(start, hours):
    return dict(
        time=[start + i * 3600 for i in range(hours)],
        wind_speed_10m=[14] * hours,
        rain=[0.13] * hours,
        showers=[0.12] * hours,
        snowfall=[0] * hours,
    )


def test_hosted_plan(client, settings, monkeypatch):
    cache.clear()
    settings.BROWSER_WEATHER = True
    settings.HERE_API_KEY = ""
    path = dict(name="Road", nodes=[[-87, 41, 0, 0], [-86, 41, 51, 3600]])
    monkeypatch.setattr("routing.planner.live_routes", lambda *args: [path])
    start = (datetime.now(UTC) + timedelta(hours=1)).replace(
        minute=0, second=0, microsecond=0
    )
    trip = dict(
        origin=dict(name="A", x=-87, y=41),
        destination=dict(name="B", x=-86, y=41),
        client_weather=True,
        departure=start.isoformat(),
        load=32000,
        interval=25,
    )

    def post(**extra):
        return client.post(
            "/api/plan", {**trip, **extra}, content_type="application/json"
        )

    queries = post().json()["weather_request"]
    params = [parse_qs(q) for q in queries]
    assert len(params) == 2
    assert all("load" not in p and "apiKey" not in p for p in params)
    count = sum(len(p["latitude"][0].split(",")) for p in params)
    rows = [hourly(int(start.timestamp()), 53)] * count
    data = dict(queries=queries, rows=rows)
    result = post(forecast=data).json()
    assert result["provider"] == "OSRM"
    assert len(result["grid"]["frames"]) == 49
    assert result["scenarios"][0]["weather"][0][0] == [14, 0.25, 0]
    assert post(forecast=dict(data, queries=queries[::-1])).status_code == 400
    assert post(forecast=dict(data, rows=rows[:-1])).status_code == 400
    settings.BROWSER_WEATHER = False
    assert post(forecast=data).status_code == 400
    cache.clear()


@pytest.mark.parametrize("value", [-1, "0", True, 10001, float("inf"), float("nan")])
def test_reject_invalid_reading(value):
    row = hourly(0, 1)
    row["rain"] = [value]
    coords = [(1, 2)]
    with pytest.raises(ValidationError):
        weather.browser_forecasts(
            coords,
            0,
            dict(queries=weather.browser_queries(coords, 0, 1), rows=[row]),
            1,
        )


def test_missing_hours_and_mismatched_timestamps():
    coords = [(1, 2)]
    row = hourly(0, 2)
    data = dict(queries=weather.browser_queries(coords, 0, 2), rows=[row])
    row["rain"][0] = None
    assert weather.browser_forecasts(coords, 0, data, 2)[coords[0]] == [
        None,
        (14, 0.25, 0),
    ]
    row["rain"][1] = None
    with pytest.raises(ServiceError):
        weather.browser_forecasts(coords, 0, data, 2)
    row["time"].reverse()
    with pytest.raises(ValidationError):
        weather.browser_forecasts(coords, 0, data, 2)
