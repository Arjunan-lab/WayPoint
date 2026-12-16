import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownUp,
  MapPin,
  Search,
  ChevronRight,
  ShieldCheck,
  TriangleAlert,
  Truck,
  Clock,
  ArrowRight,
  CalendarClock,
} from "lucide-react";
import {
  type Trip,
  type Place,
  type Snapshot,
  type Decision,
  type Score,
  request,
  sample,
  instant,
  dateField,
  band,
  bestWindow,
  fmt,
  miles,
  when,
  duration,
  risk,
  whole,
  eta,
} from "./model";
import { Status } from "./Journey";

type Run = (trip: Trip, refresh?: boolean) => void;
function PlaceField({
  label,
  value,
  change,
}: {
  label: string;
  value: Place | null;
  change: (value: Place | null) => void;
}) {
  const [text, setText] = useState(value?.name || "");
  const [query, setQuery] = useState("");
  const [show, setShow] = useState(false);
  const [highlight, setHighlight] = useState(0);
  useEffect(() => {
    if (value) setText(value.name);
  }, [value]);
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(text.trim());
      setHighlight(0);
    }, 330);
    return () => clearTimeout(t);
  }, [text]);
  const search = useQuery({
    queryKey: ["places", query],
    queryFn: ({ signal }) =>
      request<Place[]>("/api/places?q=" + encodeURIComponent(query), {
        signal,
      }),
    enabled: show && !value && query.length >= 2,
    staleTime: 3600000,
  });
  const results = search.data ?? [];
  const open = show && !value && text.trim().length >= 2;
  function select(p: Place) {
    setText(p.name);
    change(p);
    setShow(false);
  }
  return (
    <div
      className="field place"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setShow(false);
      }}
    >
      <label htmlFor={label}>{label}</label>
      <div className="inputicon">
        <MapPin />
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={label + "-choices"}
          aria-autocomplete="list"
          aria-activedescendant={
            open && results[highlight] ? label + "-" + highlight : undefined
          }
          id={label}
          autoComplete="off"
          value={text}
          placeholder="Search for a city"
          maxLength={100}
          onFocus={(e) => {
            setShow(true);
            e.target.select();
          }}
          onChange={(e) => {
            change(null);
            setText(e.target.value);
            setShow(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && open) {
              e.preventDefault();
              setShow(false);
            }
            if (open && results.length && query === text.trim()) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setHighlight(
                  (highlight +
                    (e.key === "ArrowDown" ? 1 : results.length - 1)) %
                    results.length,
                );
              }
              if (e.key === "Enter") {
                e.preventDefault();
                select(results[highlight]);
              }
            }
          }}
        />
      </div>
      {open && (
        <div className="suggestions" id={label + "-choices"} role="listbox">
          {search.isFetching || query !== text.trim() ? (
            <p>Searching…</p>
          ) : search.error ? (
            <p>{search.error.message}</p>
          ) : !results.length ? (
            <p>No matches. Try a city name or postal code.</p>
          ) : (
            results.map((p, i) => (
              <button
                key={i}
                role="option"
                type="button"
                id={label + "-" + i}
                aria-selected={highlight === i}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => select(p)}
              >
                <Search />
                {p.name}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

const currentZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const zones = [
  currentZone,
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Phoenix",
  "Asia/Kolkata",
  "Europe/London",
  "UTC",
];
export function TripForm({
  source,
  fresh,
  run,
  pending,
}: {
  source: Trip;
  fresh: boolean;
  run: Run;
  pending: boolean;
}) {
  const [origin, setOrigin] = useState<Place | null>(
    fresh ? null : source.origin,
  );
  const [destination, setDestination] = useState<Place | null>(
    fresh ? null : source.destination,
  );
  const [load, setLoad] = useState(String(source.load));
  const [zone, setZone] = useState(fresh ? currentZone : source.zone);
  const [edited, setEdited] = useState(false);
  const [time, setTime] = useState(() =>
    dateField(
      fresh
        ? Math.ceil((Date.now() + 300000) / 1800000) * 1800
        : Date.parse(source.departure) / 1000,
      zone,
    ),
  );
  const [interval, setInterval] = useState(source.interval);
  const [demo, setDemo] = useState(!fresh && source.demo);
  const [error, setError] = useState("");
  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => request<{ truck: boolean }>("/api/health"),
    staleTime: 60000,
  });
  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!origin || !destination) {
      setError("Select both places from the search results.");
      return;
    }
    try {
      const departure = instant(time, zone);
      if (
        !demo &&
        (Date.parse(departure) < Date.now() - 120000 ||
          Date.parse(departure) > Date.now() + 72 * 3600000)
      )
        throw Error("Choose a departure within the next 72 hours.");
      run(
        {
          origin,
          destination,
          departure,
          zone,
          interval,
          load: Number(load),
          demo,
          reference: demo ? source.reference : undefined,
        },
        true,
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <form className="form" onSubmit={submit}>
      {demo ? (
        <div className="samplepair">
          <b>Chicago, IL → Pittsburgh, PA</b>
          <p>Demo trip with simulated weather</p>
          <button className="link" type="button" onClick={() => setDemo(false)}>
            Use live weather or change cities <ArrowRight />
          </button>
        </div>
      ) : (
        <div className="destinations">
          <PlaceField
            label="Origin"
            value={origin}
            change={(p) => {
              setOrigin(p);
              if (p?.tz && fresh && !edited) {
                setTime(
                  dateField(
                    Math.ceil((Date.now() + 300000) / 1800000) * 1800,
                    p.tz,
                  ),
                );
                setZone(p.tz);
              }
            }}
          />
          <PlaceField
            label="Destination"
            value={destination}
            change={setDestination}
          />
          <button
            type="button"
            aria-label="Swap locations"
            className="swap secondary"
            disabled={!origin || !destination}
            onClick={() => {
              setDestination(origin);
              setOrigin(destination);
            }}
          >
            <ArrowDownUp />
          </button>
        </div>
      )}
      <div className="fields">
        <label className="field">
          Departure
          <input
            type="datetime-local"
            value={time}
            required
            onChange={(e) => {
              setEdited(true);
              setTime(e.target.value);
            }}
          />
        </label>
        <label className="field">
          Time zone
          <select
            value={zone}
            onChange={(e) => {
              setEdited(true);
              setZone(e.target.value);
            }}
          >
            {Array.from(
              new Set(
                [zone, origin?.tz, destination?.tz, ...zones].filter(Boolean),
              ),
            ).map((z) => (
              <option key={z} value={z}>
                {z?.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="fields">
        <label className="field">
          Load weight (lb)
          <input
            type="number"
            inputMode="numeric"
            required
            min="0"
            max="250000"
            value={load}
            onChange={(e) => setLoad(e.target.value)}
          />
        </label>
        <label className="field">
          Checkpoint spacing
          <select
            value={interval}
            onChange={(e) => setInterval(+e.target.value)}
          >
            {[10, 25, 50].map((n) => (
              <option key={n} value={n}>
                Every {n} miles
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="note">
        {demo
          ? "Change the time, load or spacing to explore this storm."
          : "Choose a departure within 72 hours. All times use the selected time zone."}
      </p>
      {!demo && (
        <p className="safety">
          <Truck />
          {health.data?.truck
            ? "HERE general truck profile. Verify dimensions and road restrictions separately."
            : "OSRM provides standard road estimates. It does not check truck restrictions. Use for weather planning only."}
        </p>
      )}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <div className="formactions row">
        {!demo && (
          <button
            type="button"
            className="link"
            disabled={pending}
            onClick={() => run(sample())}
          >
            Load demo trip
          </button>
        )}
        <div className="push" />
        <button className="primary" type="submit" disabled={pending}>
          {demo ? "Update demo" : "Find routes"}
          <ArrowRight />
        </button>
      </div>
    </form>
  );
}

type Detail = Snapshot & { active: number; decision: Decision };
const metric = (s: Score, l: number) =>
  s.miles.every((m) => m === 0) ? "—" : miles(s.miles[l]);
export function Analysis({
  plan,
  trip,
  decision,
  active,
  delayTab,
  run,
  pending,
}: Detail & { delayTab: boolean; run: Run; pending: boolean }) {
  const [screen, setScreen] = useState(delayTab ? 1 : 0);
  const [index, setIndex] = useState(active);
  const { routes, scenarios, departure } = plan;
  const { winner, scores } = decision;
  const selected = routes[index];
  const group = band(trip.load);
  const best = bestWindow(plan, index, trip.load);
  const bestScore = best?.bands[group].scores[index];
  const zone = trip.zone;
  const fastest = Math.min(...routes.map((r) => r.seconds));
  const later = scenarios.slice(1, 4);
  const firstChange =
    later.find(
      (s) => scores[index].eligible && !s.bands[group].scores[index].eligible,
    ) ??
    later.find((s) =>
      s.bands[group].scores[index].levels.some(
        (l, j) => l >= 2 && l > scores[index].levels[j],
      ),
    );
  const shifted = firstChange?.bands[group].scores[index];
  const affected = shifted
    ? shifted.levels.reduce(
        (best, l, j) =>
          l >= 2 &&
          l > scores[index].levels[j] &&
          (best < 0 || l > shifted.levels[best])
            ? j
            : best,
        -1,
      )
    : -1;
  const head = (
    <div className="pickroute row">
      {routes.map((r, i) => (
        <button
          key={i}
          className={i === index ? "chosen" : ""}
          onClick={() => setIndex(i)}
        >
          Route {r.id}
        </button>
      ))}
    </div>
  );
  return (
    <>
      <div className="tabs">
        {["Recommendation", "Delay resilience", "Departure times"].map(
          (name, i) => (
            <button
              key={i}
              aria-pressed={screen === i}
              onClick={() => setScreen(i)}
            >
              {name}
            </button>
          ),
        )}
      </div>
      <p className="context">
        {trip.demo ? "Demo · " : ""}
        {whole(trip.load)} lb · {when(departure, zone, "long")}{" "}
        {when(departure, zone, "abbr")} · {trip.interval} mi spacing
      </p>
      {screen === 0 && (
        <>
          <div className="finding">
            {winner !== null ? (
              <>
                <h3>
                  <ShieldCheck />
                  Route {routes[winner].id} is recommended
                </h3>
                <p>
                  {miles(scores[winner].miles[3])} severe mi and{" "}
                  {miles(scores[winner].miles[2])} high-risk mi.{" "}
                  {routes[winner].seconds > fastest
                    ? "Adds " +
                      duration(routes[winner].seconds - fastest) +
                      " over the fastest option."
                    : "It is also the fastest option."}
                </p>
              </>
            ) : (
              <>
                <h3>
                  <TriangleAlert />
                  No eligible route
                </h3>
                <p>
                  Every option has No Travel conditions or incomplete data.
                  Check later departures.
                </p>
              </>
            )}
          </div>
          <table>
            <thead>
              <tr>
                <th>Decision factor</th>
                {routes.map((r) => (
                  <th key={r.id}>Route {r.id}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                "No Travel mi",
                "Severe mi",
                "High mi",
                "Average (1–5)",
                "Travel time",
                "Moderate mi",
                "Low mi",
                "Unknown mi",
              ].map((name, k) => (
                <tr key={name}>
                  <th>{name}</th>
                  {scores.map((s, i) => (
                    <td className={i === winner ? "winning" : ""} key={i}>
                      {
                        [
                          metric(s, 4),
                          metric(s, 3),
                          metric(s, 2),
                          s.average?.toFixed(2) ?? "—",
                          duration(routes[i].seconds),
                          metric(s, 1),
                          metric(s, 0),
                          miles(s.unknown),
                        ][k]
                      }
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="reasons">
            {decision.reasons.map((text, i) => (
              <p key={i}>
                <strong>Route {routes[i].id}</strong> {text}
              </p>
            ))}
          </div>
          <p className="note">
            Eligible routes are ranked by severe miles, then high miles,
            distance-weighted average risk and finally travel time. Delay tests
            are separate.
          </p>
        </>
      )}
      {screen === 1 && (
        <>
          {head}
          <div className="finding">
            <h3>
              <Clock />
              Route {selected.id} under delay
            </h3>
            <p>
              {firstChange && shifted && affected >= 0
                ? "A " +
                  firstChange.delay +
                  "-minute delay raises the risk near mile " +
                  fmt(selected.points[affected].mile) +
                  " to " +
                  risk(shifted.levels[affected]) +
                  "." +
                  (firstChange.bands[group].winner !== null &&
                  firstChange.bands[group].winner !== index
                    ? " Route " +
                      routes[firstChange.bands[group].winner!].id +
                      " ranks first then."
                    : "")
                : !scores[index].eligible
                  ? "This route is excluded at the scheduled time."
                  : later.some((s) => !s.bands[group].scores[index].eligible)
                    ? "Some delayed forecasts are incomplete or blocked."
                    : "No new high or worse checkpoints in the tested delays."}
            </p>
          </div>
          <table className="delays">
            <thead>
              <tr>
                <th>Delay</th>
                {routes.map((r) => (
                  <th key={r.id}>Route {r.id}</th>
                ))}
                <th>Pick</th>
              </tr>
            </thead>
            <tbody>
              {scenarios.slice(0, 4).map((s) => {
                const d = s.bands[group];
                return (
                  <tr key={s.delay}>
                    <th>{s.delay ? "+" + s.delay + " min" : "On time"}</th>
                    {d.scores.map((a, i) => (
                      <td key={i}>
                        <Status level={a.unknown ? -1 : a.peak} />
                      </td>
                    ))}
                    <td>{d.winner === null ? "—" : routes[d.winner].id}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <h3>Exposure on Route {selected.id}</h3>
          <table>
            <thead>
              <tr>
                <th>Delay</th>
                <th>No Travel mi</th>
                <th>Severe mi</th>
                <th>High mi</th>
              </tr>
            </thead>
            <tbody>
              {scenarios.slice(0, 4).map((s) => (
                <tr key={s.delay}>
                  <th>{s.delay ? "+" + s.delay + " min" : "On time"}</th>
                  {[4, 3, 2].map((l) => (
                    <td key={l}>{metric(s.bands[group].scores[index], l)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note">
            Each row shifts every ETA by the same amount. The first table shows
            peak risk and the best eligible route at each delay.
          </p>
          <button className="link goto" onClick={() => setScreen(2)}>
            Compare departure times
            <ArrowRight />
          </button>
        </>
      )}
      {screen === 2 && (
        <>
          {head}
          <div className="finding">
            <h3>
              <CalendarClock />
              {best
                ? "Best tested departure · " +
                  when(departure + best.delay * 60, zone)
                : "No eligible window for Route " + selected.id}
            </h3>
            <p>
              {best && bestScore
                ? best.delay
                  ? "Waiting " +
                    best.delay +
                    " minutes gives Route " +
                    selected.id +
                    " " +
                    miles(bestScore.miles[3]) +
                    " severe mi and " +
                    miles(bestScore.miles[2]) +
                    " high-risk mi, compared with " +
                    miles(scores[index].miles[3]) +
                    " and " +
                    miles(scores[index].miles[2]) +
                    " now."
                  : "Leaving as scheduled ranks first for Route " +
                    selected.id +
                    "."
                : "Try another route or plan for a different day."}
            </p>
          </div>
          <div className="tablebox">
            <table>
              <thead>
                <tr>
                  <th>Leave</th>
                  <th>No Travel mi</th>
                  <th>Severe mi</th>
                  <th>High mi</th>
                  <th>Arrival</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {scenarios
                  .filter((s) => s.delay !== 15)
                  .map((s) => {
                    const a = s.bands[group].scores[index];
                    return (
                      <tr key={s.delay} className={s === best ? "winning" : ""}>
                        <th>{when(departure + s.delay * 60, zone)}</th>
                        {[4, 3, 2].map((l) => (
                          <td key={l}>{metric(a, l)}</td>
                        ))}
                        <td>
                          {eta(
                            departure,
                            s.delay * 60 + selected.seconds,
                            zone,
                          )}
                        </td>
                        <td>
                          {!a.eligible ? (
                            "Excluded"
                          ) : s.delay === 0 ? (
                            "Current"
                          ) : (
                            <button
                              disabled={pending}
                              className="link"
                              onClick={() =>
                                run(
                                  {
                                    ...trip,
                                    departure: new Date(
                                      (departure + s.delay * 60) * 1000,
                                    ).toISOString(),
                                  },
                                  true,
                                )
                              }
                            >
                              Replan
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          <p className="note">
            Forecast comparison keeps the driving time fixed. Replan requests a
            fresh route estimate and ranks all routes at the chosen time.
          </p>
        </>
      )}
    </>
  );
}
export function Points({
  plan,
  trip,
  active,
  decision,
  inspect,
}: Detail & { inspect: (i: number) => void }) {
  const [filter, setFilter] = useState(false);
  const route = plan.routes[active],
    score = decision.scores[active];
  const rows = route.points
    .map((p, j) => ({ ...p, j }))
    .filter(({ j }) => !filter || score.levels[j] >= 2 || score.levels[j] < 0);
  return (
    <>
      <h3>
        Route {route.id} · {route.name}
      </h3>
      <p className="context">
        Every {trip.interval} mi · All times in {trip.zone.replaceAll("_", " ")}{" "}
        · Wind in mph · Rain and snow in inches per hour
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={filter}
          onChange={(e) => setFilter(e.target.checked)}
        />{" "}
        High risk and above or missing weather
      </label>
      <div className="tablebox">
        <table className="points">
          <thead>
            <tr>
              <th>Mile</th>
              <th>ETA</th>
              <th>Wind</th>
              <th>Rain</th>
              <th>Snow</th>
              <th>Risk</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ mile, eta: t, j }) => {
              const wx = plan.scenarios[0].weather[active][j];
              return (
                <tr key={j} onClick={() => inspect(j)}>
                  <th>
                    <button
                      className="link"
                      onClick={(e) => {
                        e.stopPropagation();
                        inspect(j);
                      }}
                    >
                      {fmt(mile)}
                      <ChevronRight />
                    </button>
                  </th>
                  <td>{eta(plan.departure, t, trip.zone)}</td>
                  {[0, 1, 2].map((k) => (
                    <td key={k}>{wx ? wx[k].toFixed(k ? 3 : 1) : "—"}</td>
                  ))}
                  <td>
                    <Status level={score.levels[j]} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <p className="note">No checkpoints match this filter.</p>
      )}
    </>
  );
}

export function Guide({ demo }: { demo: () => void }) {
  return (
    <div className="guide">
      <h3>Planning a truck trip</h3>
      <p>
        Use New trip to search cities and compare road options. Tap a route or
        one of its colored segments for weather at the estimated arrival time.
        Select the load below the cities to preview its effect. On a phone
        expand the trip card first. Compare opens every available route.
      </p>
      <p>
        The forecast layer shows an interpolated regional estimate for the time
        on the slider. Dots and route strips always show risk at checkpoint
        ETAs. Open the clock menu for the overhead journey. Next hazard jumps to
        high risk or worse.
      </p>
      <h3>Driver view</h3>
      <p>
        Start a first-person simulation of the selected trip. The arrow on the
        inset map follows the route and the weather follows the nearest
        checkpoint. Choose 3D map to follow the actual road geometry in a
        tilted, heading-up map. Pause, seek, change speed or return to the map
        at the same time. The illustrated road uses compressed distances and
        smoothed turns. Scenery, lanes and signs are illustrative. Use this
        preview for planning only.
      </p>
      <h3>Risk thresholds</h3>
      <p>
        Wind is in mph. Rain and snowfall are in inches per hour. Each
        checkpoint takes the highest of the three levels.
      </p>
      <table>
        <thead>
          <tr>
            <th>Risk</th>
            <th>Wind</th>
            <th>Rain</th>
            <th>Snow</th>
          </tr>
        </thead>
        <tbody>
          {[
            ["<25", "<0.10", "<0.5"],
            ["25–<35", "0.10–<0.25", "0.5–<1"],
            ["35–<45", "0.25–<0.50", "1–<2"],
            ["45–<55", "0.50–1.00", "2–3"],
            ["≥55", ">1.00", ">3"],
          ].map((row, i) => (
            <tr key={i}>
              <th>
                <Status level={i} />
              </th>
              {row.map((value, j) => (
                <td key={j}>{value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Over 30,000 lb, winds of at least 45 mph mean No Travel. Over 40,000 lb,
        winds from 35 to below 45 mph become severe. No Travel or missing
        forecasts exclude a route.
      </p>
      <p>
        Each checkpoint represents the road halfway to its neighbors. Ratings
        run from 1 to 5. All times use the trip time zone.
      </p>
      <h3>Data and limitations</h3>
      <p>
        The demo uses simulated storms and three recorded OSRM paths. Live trips
        use Open-Meteo forecasts and OSRM road routes or HERE truck routing when
        configured. Estimates omit rest stops. Verify road restrictions, weather
        alerts and driving conditions independently.
      </p>
      <p>
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo
        </a>{" "}
        ·{" "}
        <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
          GeoNames
        </a>{" "}
        ·{" "}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap contributors
        </a>{" "}
        · OpenFreeMap
      </p>
      <button className="secondary" onClick={demo}>
        Reset to demo trip
      </button>
    </div>
  );
}
