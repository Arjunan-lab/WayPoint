import json
from datetime import UTC, datetime
from pathlib import Path

import flexpolyline
import pytest
from django.core.cache import cache

from routing import providers, weather
from routing.geometry import distinct
from routing.planner import plan


def test_hourly_window():
    values = [(10, 0.1, 0), (20, 0.3, 1.5), None]
    assert weather.interpolate(values, 0) == values[0]
    assert weather.interpolate(values, 0.25) == (12.5, 0.3, 1.5)
    assert weather.interpolate(values, 1) == values[1]
    assert weather.interpolate(values, 1.2) is None
    assert weather.interpolate(values, 22) is None


def test_weather_deduplication_and_cache(monkeypatch):
    cache.clear()
    requests = []

    def fetch(points, start, hours):
        requests.append(points)
        return {p: [(12, 0, 0)] * hours for p in points}

    monkeypatch.setattr(weather, "fetch_batch", fetch)
    coords = [(i, 42) for i in range(59)]
    assert len(weather.forecasts(coords * 3, 100000)) == 59
    weather.forecasts(coords, 100000)
    assert len(requests) == 2 and sum(map(len, requests)) == 59


def test_no_silent_missing_weather(monkeypatch):
    cache.clear()
    monkeypatch.setattr(weather, "fetch_batch", lambda *args: {})
    with pytest.raises(providers.ServiceError):
        weather.forecasts([(1, 2)], 0)


def test_precipitation_and_nulls(monkeypatch):
    record = dict(
        time=[0, 3600],
        wind_speed_10m=[10, 20],
        rain=[0.13, None],
        showers=[0.12, 0],
        snowfall=[0, 0],
    )
    monkeypatch.setattr(weather, "get_json", lambda *a, **kw: {"hourly": record})
    assert weather.fetch_batch([(1, 2)], 0, 2)[(1, 2)] == [(10, 0.25, 0), None]


def test_here_spans():
    line = flexpolyline.encode([(41, -84), (41, -83), (41, -82)])
    route = providers.parse_here(
        dict(
            sections=[
                dict(
                    polyline=line,
                    summary=dict(duration=200),
                    spans=[
                        dict(offset=0, length=20000, duration=160),
                        dict(offset=1, length=5000, duration=40),
                    ],
                )
            ]
        )
    )
    assert route["nodes"][0][:2] == [-84, 41]
    assert route["nodes"][1][3] == 160
    assert route["nodes"][-1][3] == 200


def test_osrm_adapter():
    path = providers.parse_osrm(
        dict(
            distance=3000,
            duration=500,
            geometry=dict(coordinates=[[0, 0], [1, 1], [1, 2]]),
            legs=[dict(annotation=dict(distance=[1000, 2000], duration=[100, 300]))],
        )
    )
    assert path["nodes"][1][-1] == 125
    assert path["nodes"][-1][-1] == 500
    assert not distinct(path["nodes"], path["nodes"])


def test_saved_demo_matches_api():
    result = plan(
        dict(
            demo=True,
            departure=datetime(2026, 1, 1, 14, tzinfo=UTC),
            load=32000,
            interval=25,
        )
    )
    data = json.loads(
        (Path(__file__).resolve().parents[2] / "frontend/public/demo.json").read_text(
            encoding="utf8"
        )
    )
    assert result["scenarios"][0]["bands"] == data["scenarios"][0]["bands"]
    assert result["recommendation"] == 1
    assert result["scenarios"][2]["bands"][1]["winner"] == 2
    assert len(result["grid"]["frames"]) == 49
    for scenario in result["scenarios"]:
        for group in scenario["bands"]:
            for route, item in zip(result["routes"], group["scores"], strict=True):
                assert sum(item["miles"]) == pytest.approx(route["length"])
                assert len(item["levels"]) == len(route["points"])


@pytest.mark.parametrize(
    "extra",
    [
        {"load": -1},
        {"interval": 20},
        {"load": 3.5},
        {"demo": False},
        {"origin": {"name": "Here", "x": 1000, "y": 0}},
        {"departure": "2026-99-01"},
    ],
)
def test_validation(client, extra):
    item = dict(departure="2026-12-16T09:00:00Z", demo=True, load=0, interval=25)
    response = client.post(
        "/api/plan", {**item, **extra}, content_type="application/json"
    )
    assert response.status_code == 400


def test_service_exception(client, monkeypatch):
    def failed(query):
        raise providers.ServiceError("No weather")

    monkeypatch.setattr("routing.views.plan", failed)
    response = client.post(
        "/api/plan",
        dict(departure="2026-12-16T09:00:00Z", demo=True, load=0, interval=25),
        content_type="application/json",
    )
    assert response.status_code == 503 and response.json()["detail"] == "No weather"
