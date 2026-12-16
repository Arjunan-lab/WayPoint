import json
import math
import re
import threading
import time
from functools import lru_cache
from pathlib import Path

import flexpolyline
import requests
from django.conf import settings
from django.core.cache import cache

from .geometry import at, distinct, from_sections, simplify


class ServiceError(Exception):
    """User-safe messages only. Never return a provider URL or key."""


def get_json(url, params, name, timeout=18):
    try:
        response = requests.get(
            url,
            params=params,
            timeout=(5, timeout),
            headers={"User-Agent": "WaypointWeatherPlanner/1.0"},
        )
        if response.status_code == 429:
            raise ServiceError(f"{name} reached its request limit. Try again later.")
        response.raise_for_status()
        return response.json()
    except (requests.RequestException, ValueError) as e:
        raise ServiceError(
            f"{name} is unavailable. Retry in a moment or open the demo."
        ) from e


def places(query):
    key = "place:" + query.lower().replace(" ", "_")
    cached = cache.get(key)
    if cached is not None:
        return cached
    if settings.HERE_API_KEY:
        data = get_json(
            "https://geocode.search.hereapi.com/v1/geocode",
            dict(q=query, apiKey=settings.HERE_API_KEY, limit=6),
            "HERE geocoding",
        )
        result = [
            dict(name=r["title"], x=r["position"]["lng"], y=r["position"]["lat"])
            for r in data["items"]
        ]
    else:
        city, _, region = query.partition(",")
        data = get_json(
            settings.GEO_URL,
            dict(name=city.strip(), count=30, language="en"),
            "City search",
        )
        result = []
        for r in data.get("results", []):
            state = r.get("admin1", "")
            country = r.get("country_code", "")
            if (
                region.strip()
                and region.strip().lower()
                not in (state + " " + country + " " + r.get("country", "")).lower()
            ):
                # US state abbreviation, e.g. Chicago, IL
                if STATES.get(region.strip().upper()) != state:
                    continue
            label = ", ".join(
                dict.fromkeys(x for x in (r["name"], state, country) if x)
            )
            result.append(
                dict(
                    name=label, x=r["longitude"], y=r["latitude"], tz=r.get("timezone")
                )
            )
    cache.set(key, result[:6], 86400)
    return result[:6]


STATES = dict(
    zip(
        [
            "AL",
            "AK",
            "AZ",
            "AR",
            "CA",
            "CO",
            "CT",
            "DE",
            "FL",
            "GA",
            "HI",
            "ID",
            "IL",
            "IN",
            "IA",
            "KS",
            "KY",
            "LA",
            "ME",
            "MD",
            "MA",
            "MI",
            "MN",
            "MS",
            "MO",
            "MT",
            "NE",
            "NV",
            "NH",
            "NJ",
            "NM",
            "NY",
            "NC",
            "ND",
            "OH",
            "OK",
            "OR",
            "PA",
            "RI",
            "SC",
            "SD",
            "TN",
            "TX",
            "UT",
            "VT",
            "VA",
            "WA",
            "WV",
            "WI",
            "WY",
            "DC",
        ],
        [
            "Alabama",
            "Alaska",
            "Arizona",
            "Arkansas",
            "California",
            "Colorado",
            "Connecticut",
            "Delaware",
            "Florida",
            "Georgia",
            "Hawaii",
            "Idaho",
            "Illinois",
            "Indiana",
            "Iowa",
            "Kansas",
            "Kentucky",
            "Louisiana",
            "Maine",
            "Maryland",
            "Massachusetts",
            "Michigan",
            "Minnesota",
            "Mississippi",
            "Missouri",
            "Montana",
            "Nebraska",
            "Nevada",
            "New Hampshire",
            "New Jersey",
            "New Mexico",
            "New York",
            "North Carolina",
            "North Dakota",
            "Ohio",
            "Oklahoma",
            "Oregon",
            "Pennsylvania",
            "Rhode Island",
            "South Carolina",
            "South Dakota",
            "Tennessee",
            "Texas",
            "Utah",
            "Vermont",
            "Virginia",
            "Washington",
            "West Virginia",
            "Wisconsin",
            "Wyoming",
            "District of Columbia",
        ],
        strict=True,
    )
)


def parse_osrm(route):
    coords = route["geometry"]["coordinates"]
    sections = []
    names = {}
    for leg in route["legs"]:
        for step in leg.get("steps", []):
            name = (step.get("ref") or step.get("name") or "").split(";")[0]
            name = re.sub(r"^(I|US) (\d)", r"\1-\2", name)
            if name:
                names[name] = names.get(name, 0) + step["distance"]
        ann = leg["annotation"]
        for d, t in zip(ann["distance"], ann["duration"], strict=True):
            index = len(sections)
            sections.append((coords[index : index + 2], d, t))
    if len(sections) + 1 != len(coords):
        raise ValueError("Mismatched annotation")
    # Include provider turn penalties in the cumulative ETA.
    total = sum(t for _, _, t in sections)
    length = sum(d for _, d, _ in sections)
    nodes = from_sections(
        (c, d * route["distance"] / length, t * route["duration"] / total)
        for c, d, t in sections
    )
    return {
        "name": " / ".join(sorted(names, key=names.get, reverse=True)[:2])
        or "Main roads",
        "nodes": simplify(nodes),
    }


def parse_here(route):
    pieces, names = [], {}
    for sec in route["sections"]:
        if any(n.get("severity") == "critical" for n in sec.get("notices", [])):
            raise ValueError("Critical routing notice")
        xy = [[p[1], p[0]] for p in flexpolyline.decode(sec["polyline"])]
        spans = sec.get("spans", [])
        if not spans:
            pieces.append((xy, sec["summary"]["length"], sec["summary"]["duration"]))
        for i, span in enumerate(spans):
            end = spans[i + 1]["offset"] if i + 1 < len(spans) else len(xy) - 1
            coords = xy[span["offset"] : end + 1]
            pieces.append((coords, span["length"], span["duration"]))
            for name in span.get("names", [])[:1]:
                label = name["value"]
                names[label] = names.get(label, 0) + span["length"]
    nodes = from_sections(pieces)
    ratio = sum(s["summary"]["duration"] for s in route["sections"]) / nodes[-1][3]
    for node in nodes:
        node[3] *= ratio
    return {
        "name": " / ".join(sorted(names, key=names.get, reverse=True)[:2])
        or "Truck route",
        "nodes": simplify(nodes),
    }


_osrm_lock = threading.Lock()
_last_call = 0


def query_routes(pair, depart, via=None):
    global _last_call
    a, b = pair
    if settings.HERE_API_KEY:
        params = dict(
            origin=f"{a[1]},{a[0]}",
            destination=f"{b[1]},{b[0]}",
            transportMode="truck",
            departureTime=depart.isoformat(),
            alternatives=0 if via else 2,
            spans="length,duration,names",
            apiKey=settings.HERE_API_KEY,
        )
        params["return"] = "polyline,summary"
        if via:
            params["via"] = f"{via[1]},{via[0]}"
        raw = get_json(
            "https://router.hereapi.com/v8/routes", params, "HERE truck routing"
        )
        parser = parse_here
    else:
        points = [a, via, b] if via else [a, b]
        segment = ";".join(f"{x:.6f},{y:.6f}" for x, y in points)
        params = dict(
            overview="full",
            geometries="geojson",
            steps="true",
            alternatives="false" if via else "2",
            annotations="distance,duration",
        )
        with _osrm_lock:
            time.sleep(max(0, 1.05 - (time.monotonic() - _last_call)))
            _last_call = time.monotonic()
            raw = get_json(
                f"{settings.OSRM_URL}/route/v1/driving/{segment}",
                params,
                "Road routing",
            )
        parser = parse_osrm
    for route in raw.get("routes", []):
        try:
            yield parser(route)
        except (KeyError, IndexError, ValueError, ZeroDivisionError, TypeError):
            continue


def live_routes(pair, depart, refresh=False):
    key = (
        "routes:"
        + str(pair).replace(" ", "")
        + (depart.isoformat() if settings.HERE_API_KEY else "")
    )
    paths = None if refresh else cache.get(key)
    if paths:
        return paths
    paths = []

    def add(via=None):
        for path in query_routes(pair, depart, via):
            if paths and path["nodes"][-1][2] > 1.6 * paths[0]["nodes"][-1][2]:
                continue
            if all(distinct(old["nodes"], path["nodes"]) for old in paths):
                paths.append(path)
            if len(paths) == 3:
                return

    add()
    if not paths:
        raise ServiceError("No usable road route was returned. Check the endpoints.")
    # Some providers return only a primary. Try real routes through offset midpoints.
    a, b = pair
    mid = at(paths[0]["nodes"], paths[0]["nodes"][-1][2] / 2)
    c = math.cos(math.radians(mid[1]))
    for scale in (0.105, -0.105, 0.19, -0.19):
        if len(paths) == 3:
            break
        via = (mid[0] - (b[1] - a[1]) * scale / c, mid[1] + (b[0] - a[0]) * scale * c)
        try:
            add(via)
        except ServiceError:
            break
    cache.set(key, paths, 600)
    return paths


@lru_cache(maxsize=1)
def demo_routes():
    return json.loads(Path(__file__).with_name("sample.json").read_text())
