import time

from django.conf import settings

from .geometry import checkpoints
from .providers import ServiceError, demo_routes, live_routes
from .risk import BANDS, OFFSETS, assess, band, decision
from .weather import (
    browser_forecasts,
    browser_queries,
    corridor,
    forecasts,
    interpolate,
    location,
    storm,
)


def plan(query):
    demo = query["demo"]
    departure = query["departure"].timestamp()
    start = int(departure // 3600) * 3600
    if demo:
        paths = demo_routes()
        reference = query.get("reference", query["departure"]).timestamp()
        shift = (departure - reference) / 3600
    else:
        pair = [(query[key]["x"], query[key]["y"]) for key in ("origin", "destination")]
        paths = live_routes(pair, query["departure"], query.get("refresh", False))
    if any(p["nodes"][-1][3] > 48 * 3600 for p in paths):
        raise ServiceError("This trip exceeds the 48-hour planner. Try a shorter leg.")
    routes = []
    for i, p in enumerate(paths):
        nodes = p["nodes"]
        routes.append(
            dict(
                id=chr(65 + i),
                name=p["name"],
                nodes=nodes,
                seconds=nodes[-1][3],
                length=nodes[-1][2],
                points=checkpoints(nodes, query["interval"]),
            )
        )
    grid, coords = corridor(paths, demo)
    if demo:

        def read(p, h):
            return storm(*p, h + shift)
    else:
        samples = [location(p["x"], p["y"]) for r in routes for p in r["points"]]
        if len(samples) > 650:
            raise ServiceError("Too many locations. Choose wider checkpoint spacing.")
        if query.get("client_weather") and settings.BROWSER_WEATHER:
            ordered = sorted(set(samples + coords))
            if "forecast" not in query:
                return {"weather_request": browser_queries(ordered, start)}
            series = browser_forecasts(ordered, start, query["forecast"])
        else:
            series = forecasts(samples + coords, start)

        def read(p, h):
            return interpolate(series.get(p), h + (departure - start) / 3600)

    # Store the weather field once, independent of load. The map reuses all 49 frames.
    grid["frames"] = [[read(p, h) for p in coords] for h in range(49)]
    results = []
    for delay in OFFSETS:
        readings = [
            [
                read(location(p["x"], p["y"]), p["eta"] / 3600 + delay / 60)
                for p in r["points"]
            ]
            for r in routes
        ]
        options = []
        for load in BANDS:
            scores = [
                assess(r["points"], wx, load)
                for r, wx in zip(routes, readings, strict=True)
            ]
            options.append(dict(scores=scores, **decision(routes, scores)))
        results.append(dict(delay=delay, weather=readings, bands=options))
    return dict(
        routes=routes,
        grid=grid,
        scenarios=results,
        departure=departure,
        recommendation=results[0]["bands"][band(query["load"])]["winner"],
        provider="Demo" if demo else ("HERE Truck" if query.get("here") else "OSRM"),
        generated=int(time.time()),
    )
