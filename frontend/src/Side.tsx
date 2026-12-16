import { useEffect, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  Pencil,
  ArrowRight,
  GitCompareArrows,
  ChevronUp,
  CalendarDays,
  Weight,
  ChevronRight,
  ChevronDown,
  ShieldCheck,
  TriangleAlert,
  Timer,
  RefreshCw,
} from "lucide-react";
import {
  type Snapshot,
  type Decision,
  when,
  color,
  risk,
  fmt,
  whole,
  miles,
  band,
  duration,
  eta,
} from "./model";
import type { Selection } from "./Journey";

type Shared = Snapshot & {
  active: number;
  decision: Decision;
  choose: (i: number) => void;
  pick: (s: Selection) => void;
  open: (name: string) => void;
};
type Props = Shared & {
  drive: () => void;
  saved: boolean;
  save: () => void;
  weight: (load: number) => void;
  refresh: () => void;
};
export function Compare(props: Shared) {
  const { decision, plan, choose, active, trip, open } = props;
  return (
    <>
      <p className="note">
        Checkpoints every {trip.interval} mi. Select a route or inspect a
        colored segment for weather at arrival.
      </p>
      {decision.winner === null && (
        <p className="notice">
          No eligible route. Review the risks or test a later departure.
        </p>
      )}
      {plan.routes.length < 3 && (
        <p className="note">
          Only {plan.routes.length} distinct road{" "}
          {plan.routes.length === 1 ? "route was" : "routes were"} available.
        </p>
      )}
      <div className="routes">
        {plan.routes.map((r, i) => {
          const s = decision.scores[i],
            winner = i === decision.winner;
          return (
            <article
              key={r.id}
              style={{ "--priority": winner ? -1 : 0 } as React.CSSProperties}
              className={"route " + (i === active ? "selected" : "")}
            >
              <button
                className="routeBody"
                aria-pressed={i === active}
                onClick={() => {
                  choose(i);
                }}
              >
                <div className="row routeName">
                  <span className="letter">{r.id}</span>
                  <strong title={r.name}>{r.name}</strong>
                  <div className="push" />
                  {winner ? (
                    <span className="recommend">
                      <ShieldCheck />
                      Recommended
                    </span>
                  ) : !s.eligible ? (
                    <span className={"badge " + (s.peak === 4 ? "r4" : "r-1")}>
                      {s.peak === 4 ? "No Travel" : "Incomplete"}
                    </span>
                  ) : (
                    <ChevronRight />
                  )}
                </div>
                <div className="row meta">
                  <strong>{duration(r.seconds)}</strong>
                  <b>·</b>
                  {whole(r.length)} mi<b>·</b>ETA{" "}
                  {eta(plan.departure, r.seconds, trip.zone)}
                </div>
              </button>
              <Strip {...props} active={i} />{" "}
            </article>
          );
        })}
      </div>

      <button
        className="secondary compare-analysis"
        onClick={() => open("analysis")}
      >
        Why this route?
        <ChevronRight />
      </button>
    </>
  );
}
function Strip({
  active: i,
  plan,
  decision,
  trip,
  choose,
  pick,
  open,
}: Shared) {
  const r = plan.routes[i],
    s = decision.scores[i];
  return (
    <>
      {" "}
      <div className="finger">
        {r.points.map((p, j) => (
          <button
            key={j}
            title={
              "Mile " +
              fmt(p.mile) +
              " · " +
              risk(s.levels[j]) +
              " · " +
              when(plan.departure + p.eta, trip.zone)
            }
            aria-label={
              "Route " + r.id + " mile " + fmt(p.mile) + " " + risk(s.levels[j])
            }
            style={{
              width: (p.span * 100) / r.length + "%",
              background: color(s.levels[j]),
            }}
            onClick={() => {
              pick({ i, j });
            }}
          />
        ))}
      </div>
      <div className="row exposure">
        <i style={{ background: color(s.peak) }} />
        {s.unknown
          ? miles(s.unknown) + " mi unknown"
          : s.peak === 0
            ? "Low risk throughout"
            : miles(s.miles[s.peak]) +
              " mi " +
              risk(s.peak) +
              (s.peak < 4 ? " risk" : "")}
        <div className="push" />
        <button
          className="link"
          onClick={() => {
            choose(i);
            open("points");
          }}
        >
          {r.points.length} checkpoints
          <ChevronRight />
        </button>
      </div>
    </>
  );
}
export function Wheel() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.4" />
      <circle cx="12" cy="12" r="2" />
      <path d="M2.8 10.3Q12 6.5 21.2 10.3M3 12.8Q9.2 12.9 10.5 21M21 12.8Q14.8 12.9 13.5 21" />
    </svg>
  );
}
export default function Side(props: Props) {
  const {
    plan,
    trip,
    decision,
    active,
    open,
    saved,
    save,
    drive,
    weight,
    refresh,
  } = props;
  const [loadOpen, setLoadOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const reset = () => setExpanded(false);
    const query = matchMedia("(max-width:900px)");
    query.addEventListener("change", reset);
    return () => query.removeEventListener("change", reset);
  }, []);
  const route = plan.routes[active],
    score = decision.scores[active];
  const changed = plan.scenarios[0].bands[0].scores[active].levels.filter(
    (v, i) => v !== score.levels[i],
  ).length;
  const delay = plan.scenarios.slice(1, 4).find((s) => {
    const test = s.bands[band(trip.load)].scores[active];
    return (
      test.peak > score.peak ||
      test.miles[3] > score.miles[3] ||
      test.miles[4] > score.miles[4]
    );
  });
  const first = delay?.bands[band(trip.load)].scores[active];
  const at = first ? first.levels.indexOf(first.peak) : 0;

  return (
    <aside className={expanded ? "raised" : ""} aria-label="Trip details">
      <div className="row endpoints">
        <button
          className="cities"
          title={trip.origin.name + " → " + trip.destination.name}
          onClick={() => open("edit")}
        >
          <span>{trip.origin.name.split(",")[0]}</span>
          <ArrowRight />
          <span>{trip.destination.name.split(",")[0]}</span>
        </button>
        <div className="push" />
        <button
          aria-label="Edit"
          title="Edit trip"
          onClick={() => open("edit")}
        >
          <Pencil />
        </button>
        <button
          aria-label={saved ? "Remove from saved trips" : "Save trip"}
          title={saved ? "Remove from saved trips" : "Save trip"}
          onClick={save}
        >
          {saved ? <BookmarkCheck fill="currentColor" /> : <Bookmark />}
        </button>
        <button
          className="mobile"
          aria-expanded={expanded}
          aria-label={expanded ? "Collapse trip panel" : "Expand trip panel"}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <ChevronDown /> : <ChevronUp />}
        </button>
      </div>
      <div className="more">
        <div className="facts row">
          <button onClick={() => open("edit")} title="Edit departure time">
            <CalendarDays />
            {when(plan.departure, trip.zone, "long")}{" "}
            {when(plan.departure, trip.zone, "abbr")}
          </button>
          <button
            aria-expanded={loadOpen}
            onClick={() => setLoadOpen(!loadOpen)}
          >
            <Weight />
            {whole(trip.load)} lb
            <ChevronDown />
          </button>
        </div>
        {loadOpen && (
          <div className="loadPanel">
            <div className="row">
              <h3>Load impact</h3>
              <div className="push" />
              <input
                aria-label="Load in pounds"
                type="number"
                min={0}
                max={250000}
                value={trip.load}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) =>
                  weight(
                    Math.max(0, Math.min(250000, Math.round(+e.target.value))),
                  )
                }
              />{" "}
              lb
            </div>
            <input
              type="range"
              min="0"
              max={Math.max(60000, trip.load)}
              step="1000"
              value={trip.load}
              aria-label="Cargo weight"
              onChange={(e) => weight(+e.target.value)}
            />
            <p>
              Route {route.id} · {changed} checkpoints affected by cargo weight.{" "}
              {score.miles[4]
                ? miles(score.miles[4]) + " mi marked No Travel."
                : ""}
            </p>
          </div>
        )}
      </div>
      <div className="routemain">
        <div className="row corridor">
          <button
            className="currentroute"
            onClick={() => open("compare")}
            title={"Compare routes · " + route.name}
          >
            <span className="letter">{route.id}</span>
            <strong>{route.name}</strong>
            <ChevronDown />
          </button>
          <div className="push" />
          <button
            className="why"
            aria-label="Why this route?"
            title="Why this route?"
            onClick={() => open("analysis")}
          >
            {decision.winner === active ? (
              <span className="recommend">
                <ShieldCheck />
                Recommended
              </span>
            ) : !score.eligible ? (
              <span className={"badge r" + (score.peak === 4 ? 4 : -1)}>
                {score.peak === 4 ? "No Travel" : "Incomplete"}
              </span>
            ) : (
              "Why this route?"
            )}
          </button>
        </div>
        <div className="row metrics">
          <strong>{duration(route.seconds)}</strong>
          <span>{whole(route.length)} mi</span>
          <span>ETA {eta(plan.departure, route.seconds, trip.zone)}</span>
        </div>
        {decision.winner === null && (
          <p className="notice">No eligible route. Review departure times.</p>
        )}
        <Strip
          {...props}
          pick={(s) => {
            setExpanded(false);
            props.pick(s);
          }}
        />
      </div>
      <div className="more">
        <button
          className="insight"
          onClick={() => open("delay")}
          title="Delay resilience"
        >
          {delay ? <TriangleAlert /> : <Timer />}
          <span>
            {!score.eligible ? (
              "Explore later departure times"
            ) : delay && first ? (
              <>
                {delay.delay} min delay · {risk(first.peak)} near mile{" "}
                {whole(route.points[at].mile)}
              </>
            ) : (
              "Check delay resilience"
            )}
          </span>
          <ChevronRight />
        </button>
        {!trip.demo && (
          <div className="provider note">
            {" "}
            {plan.provider} · Open-Meteo · {when(plan.generated, trip.zone)}{" "}
            <button onClick={refresh}>
              <RefreshCw />
              Refresh
            </button>
            <p>
              {plan.provider === "OSRM"
                ? "General road estimates. Truck restrictions are not checked."
                : "General truck profile. Verify vehicle restrictions."}
            </p>
          </div>
        )}
      </div>
      <div className="actions">
        <button
          className="secondary"
          onClick={() => {
            setExpanded(false);
            open("compare");
          }}
          aria-label="Compare routes"
        >
          <GitCompareArrows />
          Compare ({plan.routes.length})
        </button>
        <button
          className="primary"
          onClick={() => {
            setExpanded(false);
            drive();
          }}
        >
          <Wheel />
          Driver view
        </button>
      </div>
    </aside>
  );
}
