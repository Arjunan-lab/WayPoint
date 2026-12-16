# WAYPOINT

A weather-aware road trip planner for truck drivers. Compare routes, see the forecast at each checkpoint's arrival time, then test how a delay or a heavier load changes the choice.

[Open WAYPOINT](https://waypoint-arjunan.onrender.com/) · No account required. The free Render instance may take about a minute to wake up.

## Run on Windows

Open **Start WAYPOINT.cmd**. Keep the console open during the session. The script starts a server on this machine and opens your browser. Press Ctrl+C in that window to stop it.

The release ZIP includes the compiled web client. Extract the whole folder before opening the launcher. Python 3.11 or newer and an internet connection are needed for the first run. It installs server dependencies in a private `.venv` inside the project. A source checkout without `frontend/dist` also needs Node.js 22.19 or newer and npm. macOS and Linux users can start with `python3 launch.py`.

The default address is [127.0.0.1 on port 8031](http://127.0.0.1:8031/). If that port is busy, the launcher prints the alternate address. Run `python launch.py --check` to verify setup without starting the browser. The interactive map requires WebGL 2 and access to OpenFreeMap.

## Try it

1. Open the demo. Chicago to Pittsburgh has three recorded road routes and a fictional storm. The initial 32,000 lb load blocks Route A. B has 50 high-risk miles to C's 100.
2. Use **Compare** for all routes, or select a time label directly on the map. Click the colored strip under B near mile 250 to see the checkpoint weather. Click the map's fit button to return to all routes.
3. Choose **Driver view** to begin the trip. Select **3D map** to follow the route on a tilted map, **Windshield** to see the simulated road, or **Map view** to see all routes. Use the clock menu at the left of the playback bar for **Journey** and **Forecast**. Forecast covers 48 hours after departure. Change the layer to wind, rain, snow or off.
4. In **Trip analysis**, check **Delay resilience**. B loses eligibility at +30 min, with C ranking first then. In **Departure times**, select A and compare later windows. Replan to update the trip.
5. Click the load value and test 30,000 vs 30,001 lb. A changes from Severe to No Travel on its windiest sections. At 40,001 lb more sections can change.
6. Select **New trip**, type a city or postal code in each field and choose a search result. Verify the time zone and enter the departure, cargo weight and checkpoint spacing. Use **Find routes**. Bookmark useful inputs to this browser. Reopening a saved live trip lets you set a current departure and request updated data.

## Driver view

- The dashboard shows the selected route and its arrival-time risk strip. On a phone, expand the trip card with the up arrow to access departure, load and delay controls. Tap **Compare** for the other routes. To show checkpoint dots on every route, open **Weather risk** and enable **All routes**.
- Enter **Driver view** to simulate the selected trip, or first select a checkpoint to start from that mile. Playback starts automatically on a fresh journey unless your device requests reduced motion. The progress bar, playback speed and pause state carry across camera changes during a journey.
- **Windshield** draws an illustrative cab view at truck height. The inset tracks the planned location. Bends follow smoothed route headings. Distances are compressed, scenery and signs are generated, and the sky and precipitation illustrate local trip time and the nearest weather sample. The displayed speed is estimated from the route timing. This is a planning simulation, without street photography, GPS or live vehicle telemetry.
- **3D map** follows the same location using the actual route line and map tiles. The map turns with the route. Use **Map view** to return to the overview and regional weather layer. Map tiles require a network connection and WebGL.
- Press play or pause, scrub the clock, change speed between 0.5× and 4× or use the skip icon to visit the next checkpoint rated High or worse. Select the weather readings to inspect the nearest checkpoint. The readings show forecast risk at that checkpoint's ETA.

## What the estimates mean

This is a planning prototype. Verify weather alerts, road closures, vehicle restrictions and driving limits independently. No route is certified safe or legal for a particular truck.

- The default [OSRM road profile](https://project-osrm.org/docs/v5.24.0/api/#route-service) supplies general road geometry and driving durations. It does not account for truck limits, driver breaks or time-dependent traffic. The service can return fewer alternatives than requested. WAYPOINT then tries up to four offset intermediate points through the same routing service. It filters near-duplicates and detours over 1.6 times the first distance. A route through an intermediate point may use local roads. The UI reports if fewer than three alternatives survive.
- Set `HERE_API_KEY` in the server environment before starting to use [HERE geocoding and truck routing](https://docs.here.com/routing/docs/routing-v8-truck-routing) with departure time and a general truck profile. Critical routing notices are excluded. Cargo weight is not gross vehicle weight. Axle weights, full vehicle mass, dimensions and hazardous cargo are not supplied. The key stays on the server.
- Live weather and default city search use [Open-Meteo](https://open-meteo.com/en/docs) and [GeoNames](https://www.geonames.org/). Map data comes from [OpenFreeMap](https://openfreemap.org/), OpenMapTiles and [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Search queries and route coordinates go to the selected providers. Weather requests send coordinates without cargo weight. Saved trip inputs are local to the browser.
- Live departure is limited to the next 72 hours. The planner accepts endpoints 1 to 2,350 approximate straight-line miles apart, trips up to 48 driving hours and at most 650 total checkpoints. Long hauls need separate legs. ETAs and comparison times use the selected trip zone throughout, including across state lines.
- The sample uses three OSRM road geometries in `backend/routing/sample.json`. The simulated weather in `weather.storm` repeats every 24 hours for demonstrations. The initial response is precomputed in `frontend/public/demo.json`. Rebuild it after policy, weather or sample changes with `python backend/export_demo.py` before building the frontend. The demo does not replace live data when a provider fails.

## Decision method

The API normalizes each path into longitude, latitude, cumulative road miles and elapsed seconds. OSRM annotations or HERE spans supply distance and duration. A compact path retains significant turns and time changes. The generator interpolates both location and driving time every 10, 25 or 50 miles, always including the origin and destination. Each point owns the interval halfway to its neighbors. Endpoints have half-intervals and the last partial segment keeps its true length.

Live forecasts are deduplicated to four decimal places, fetched in batches of up to 40 locations and cached for 15 minutes. A separate 60-point regional grid covers the live map. Wind uses linear interpolation of hourly 10 m speeds. Rain plus showers and snow depth use the hourly accumulation ending at or just after the ETA. A missing interval stays unknown. Grid interpolation is only for visualization. Route decisions use checkpoint observations.

On Render with the public Open-Meteo endpoint, the web app sets `client_weather` on live plans. Django returns the ordered forecast queries for 53 hours starting at the departure hour. The browser requests those forecasts directly from Open-Meteo, caches them in the tab and sends the hourly rows back to `/api/plan` with the trip. Django checks the requested locations, timestamps and values before scoring. These readings are specific to that request and never enter the shared cache. Local installations, custom providers and clients that omit `client_weather` use server-side forecasts. Public APIs can rate-limit requests, particularly from shared hosting.

| Level | Wind, mph | Rain, in/h | Snow, in/h |
|---|---|---|---|
| Low, 1 | <25 | <0.10 | <0.5 |
| Moderate, 2 | 25 to <35 | 0.10 to <0.25 | 0.5 to <1 |
| High, 3 | 35 to <45 | 0.25 to <0.50 | 1 to <2 |
| Severe, 4 | 45 to <55 | 0.50 to 1.00 inclusive | 2 to 3 inclusive |
| No Travel, 5 | ≥55 | >1.00 | >3 |

At overlapping interior precipitation boundaries the higher class wins. Wind from 45 to below 55 mph becomes No Travel above 30,000 lb. Wind from 35 to below 45 mph becomes Severe above 40,000 lb. Exactly 30,000 and 40,000 do not cross the respective thresholds. Each checkpoint takes the maximum class.

Any No Travel or unknown checkpoint excludes the route. Eligible routes compare severe miles, high miles, distance-weighted mean score and seconds in that order. Provider order resolves exact ties. If none qualify there is no recommendation. The user can still inspect excluded routes.

The API computes all three weight bands at 0, 15, 30, 60, 90 and 120 minutes of delay. Delay testing uses the first four times. The departure comparison uses 30-minute steps over two hours with fixed driving durations. Earlier times win exact ties. Replan requests fresh road geometry and timing. Local previews never change the scheduled ranking until the driver changes the actual trip inputs.

## Development

Run from the project root with Python 3.11+ and Node.js 22.19+. The Windows commands below use the project interpreter directly.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
.\.venv\Scripts\python.exe backend/manage.py runserver 127.0.0.1:8031
```

In another terminal start Vite. It proxies API calls to Django.

```powershell
cd frontend
npm ci
npm run dev
```

For checks and a release build, start from the project root.

```powershell
.\.venv\Scripts\python.exe -m pytest backend
cd frontend
npm test
npm run build
```

- `GET /api/health` returns readiness and whether HERE is configured.
- `GET /api/places?q=Chicago` returns city candidates with longitude x and latitude y.
- `POST /api/plan` accepts JSON with origin and destination objects containing name, x and y, ISO departure with offset, integer load in pounds, and interval. The response includes routes, checkpoint timing, a 49-frame weather grid, three weight bands per scenario, exclusions and recommendation indices. Set demo to true to use the recorded paths.

The frontend is React, TypeScript, Vite, TanStack Query and MapLibre GL JS. Canvas draws the interpolated field, road traces and checkpoints. Django REST Framework handles validation and decisions. Waitress and WhiteNoise serve the API and static client together. No database or sign-in is needed.

## Hosting

### Render

In the Render dashboard, choose **New → Blueprint** and connect the repository on the `main` branch. Review `render.yaml` and deploy the single free Docker web service. The Blueprint generates a Django secret. The server adds the hostname Render assigns to the list of permitted hosts. Add any custom domains to `ALLOWED_HOSTS` separately.

Check `/api/health` on the deployed URL, open the demo and plan a new trip to verify the external providers. Free instances can take a little time to start after inactivity. The map requires WebGL and network access.

### Other Docker hosts

The included Dockerfile builds the client and serves the complete app from the same origin. Build with `docker build -t waypoint .` and test locally with `docker run --rm -p 127.0.0.1:8000:8000 waypoint`. For a hosted instance set `ALLOWED_HOSTS` to comma-separated hostnames without schemes, set a private `SECRET_KEY`, and configure HTTPS on the host. The container reads `PORT`, default 8000. Use `/api/health` for the health check.

Use a suitable routing service and weather plan before exposing the app to sustained traffic. The public endpoints are for light demonstrations. The server supports overrides through `OSRM_URL`, `WEATHER_URL` and `GEO_URL`. Caching and throttling are process-local. Review provider terms, set up shared caching and rate limits for larger deployments, and keep all keys out of source control.
