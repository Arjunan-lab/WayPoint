import { useState, useEffect, useRef } from "react";
import {
  ChevronDown,
  Play,
  Pause,
  SkipForward,
  CloudSun,
  Truck,
  Wind,
  CloudRain,
  Snowflake,
  X,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";
import {
  type Snapshot,
  type Decision,
  whole,
  fmt,
  risk,
  color,
  when,
  truckAt,
  duration,
} from "./model";
import { Wheel } from "./Side";
import Driver from "./Driver";
import { Atlas } from "./Atlas";

export type Selection = { i: number; j: number } | null;
export function Status({ level }: { level: number }) {
  return (
    <span className={"badge r" + level}>
      <i style={{ background: color(level) }} />
      {risk(level)}
    </span>
  );
}
type Props = Snapshot & {
  active: number;
  decision: Decision;
  choose: (i: number) => void;
  focus: Selection;
  pick: (s: Selection) => void;
  full: boolean;
  toggle: () => void;
  paused: boolean;
  driver: boolean;
  setDriver: (on: boolean) => void;
  open: (page: string) => void;
};
export default function Journey(props: Props) {
  const {
    plan,
    trip,
    decision,
    active,
    focus,
    pick,
    paused,
    driver,
    setDriver,
    open,
  } = props;
  const [follow, setFollow] = useState(false);
  const [menu, setMenu] = useState(false);
  const selector = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => {
      if (!selector.current?.contains(e.target as HTMLElement)) setMenu(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setMenu(false);
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [menu]);
  const [play, setPlay] = useState(false),
    [journey, setJourney] = useState(false);
  const [time, setTime] = useState(0),
    [speed, setSpeed] = useState(1);
  const route = plan.routes[active],
    score = decision.scores[active],
    zone = trip.zone;
  const end = journey ? route.seconds : 48 * 3600;
  const current = Math.min(time, end);
  const target = useRef(time);
  useEffect(() => {
    if (paused || focus) setPlay(false);
    if (focus && journey) {
      target.current = route.points[focus.j].eta;
      setTime(target.current);
    }
  }, [paused, focus, route, journey]);
  useEffect(() => {
    if (!driver) {
      setFollow(false);
      return;
    }
    setMenu(false);
    if (!journey || focus || target.current >= route.seconds) {
      const start = focus ? route.points[focus.j].eta : 0;
      target.current = start;
      setTime(start);
      setJourney(true);
      pick(null);
      setPlay(
        !matchMedia("(prefers-reduced-motion: reduce)").matches &&
          start < route.seconds,
      );
    }
  }, [driver]);
  useEffect(() => {
    setTime((t) => Math.min(t, end));
    if (target.current >= end) {
      target.current = end;
      setPlay(false);
    }
  }, [end]);
  useEffect(() => {
    if (!play) return;
    let frame = 0,
      prev = performance.now();
    function tick(now: number) {
      const delta = Math.min(200, now - prev);
      if (delta >= (driver && !follow ? 14 : 32)) {
        prev = now;
        target.current = Math.min(
          end,
          target.current +
            delta *
              (journey ? Math.min(0.36, route.seconds / 18000) : 3.6) *
              speed,
        );
        setTime(target.current);
        if (target.current >= end) {
          setPlay(false);
          return;
        }
      }
      frame = requestAnimationFrame(tick);
    }
    target.current = current;
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [play, speed, end, journey, driver, follow]);
  function seek(t: number) {
    setPlay(false);
    pick(null);
    setTime(t);
    target.current = t;
  }
  function mode(truck: boolean) {
    setMenu(false);
    setDriver(false);
    setJourney(truck);
    seek(0);
  }
  const position = truckAt(route.nodes, current);
  const nearest = route.points.reduce(
    (best, p, i) =>
      Math.abs(p.mile - position[2]) <
      Math.abs(route.points[best].mile - position[2])
        ? i
        : best,
    0,
  );
  const next = route.points.findIndex(
    (p, i) => p.eta > current + 1 && score.levels[i] >= 2,
  );
  const first = score.levels.findIndex((l) => l >= 2);
  const nextIndex = next < 0 ? first : next;
  const j = focus?.j ?? nearest,
    p = route.points[j],
    level = score.levels[j];
  const wx = plan.scenarios[0].weather[active][j];
  const hour = plan.departure + current;
  const jump = (j: number) => {
    seek(route.points[j].eta);
    setJourney(true);
    pick({ i: active, j });
  };
  return (
    <section
      className={
        "stage" +
        (focus ? " inspecting" : "") +
        (driver && follow ? " following" : "")
      }
      aria-label={driver ? "First-person journey" : "Weather map"}
    >
      {driver && (
        <Driver
          follow={follow}
          toggleFollow={() => setFollow(!follow)}
          warning={
            score.eligible
              ? ""
              : score.peak === 4
                ? "No Travel on this route"
                : "Incomplete forecast"
          }
          route={route}
          position={position}
          wx={wx}
          clock={hour}
          zone={zone}
          title={trip.destination.name.split(",")[0]}
          compare={() => open("compare")}
          exit={() => setDriver(false)}
          inspect={() => jump(nearest)}
        >
          <Status level={level} />
        </Driver>
      )}
      <div className="mapwrap">
        <Atlas
          {...props}
          follow={driver && follow}
          time={current}
          journey={journey}
          focus={focus?.j ?? null}
          pick={(i, j) => pick({ i, j })}
        />
      </div>
      {(focus || (journey && !driver)) && p && (
        <section
          className={"detail float " + (focus ? "opened" : "tracking")}
          aria-label="Checkpoint weather"
        >
          <div className="row">
            <h3>
              {focus
                ? "Mile " + fmt(p.mile)
                : current === end
                  ? "Arrived"
                  : "Mile " + whole(position[2]) + " of " + whole(route.length)}
            </h3>
            <Status level={level} />
            <button
              aria-label="Close checkpoint"
              onClick={() => {
                if (focus) pick(null);
                else mode(false);
              }}
            >
              <X />
            </button>
          </div>
          <p>
            Route {route.id} ·{" "}
            {focus ? "Checkpoint " + (j + 1) : "Near mile " + whole(p.mile)} ·
            ETA {when(plan.departure + p.eta, zone)}{" "}
            {when(plan.departure + p.eta, zone, "abbr")}
          </p>
          {wx && (
            <div className="readings">
              {[Wind, CloudRain, Snowflake].map((Icon, i) => (
                <div key={i}>
                  <span>
                    <Icon />
                    {["Wind", "Rain", "Snow"][i]}
                  </span>
                  <strong>
                    {i === 0 ? fmt(wx[i]) : Number(wx[i].toFixed(3))}
                  </strong>{" "}
                  {i ? "in/h" : "mph"}
                </div>
              ))}
            </div>
          )}
          <p className="cause">
            {level >= 2 && <TriangleAlert />}
            {score.reasons[j]}
          </p>
          {focus && (
            <div className="stepper row">
              <button
                onClick={() =>
                  journey ? jump(j - 1) : pick({ i: active, j: j - 1 })
                }
                disabled={!j}
              >
                <ChevronLeft />
                Previous
              </button>
              <small>{whole(trip.load)} lb</small>
              <button
                onClick={() =>
                  journey ? jump(j + 1) : pick({ i: active, j: j + 1 })
                }
                disabled={j === route.points.length - 1}
              >
                Next
                <ChevronRight />
              </button>
            </div>
          )}
        </section>
      )}
      <div className="timeline float">
        <div className="row scrub">
          <div className="timePicker" ref={selector}>
            <button
              className="moment"
              title={when(hour, zone, "long") + " · Change playback mode"}
              aria-expanded={menu}
              aria-label="Playback mode"
              onClick={() => setMenu(!menu)}
            >
              <span>
                {journey
                  ? current === end
                    ? "Arrived"
                    : "Mile " + whole(position[2])
                  : "Forecast"}
                <ChevronDown />
              </span>
              <strong>
                <span className="datepart">{when(hour, zone, "day")}, </span>
                {when(hour, zone)} {when(hour, zone, "abbr")}
              </strong>
            </button>
            {menu && (
              <div className="modes float">
                <button aria-pressed={!journey} onClick={() => mode(false)}>
                  <CloudSun />
                  Forecast
                </button>
                <button
                  aria-pressed={journey && !driver}
                  onClick={() => {
                    if (driver) {
                      setDriver(false);
                      setMenu(false);
                    } else mode(true);
                  }}
                >
                  <Truck />
                  Journey
                </button>
                {!driver && (
                  <button onClick={() => setDriver(true)}>
                    <Wheel />
                    Driver view
                  </button>
                )}
              </div>
            )}
          </div>
          <button
            className="play"
            aria-label={
              play ? "Pause" : journey ? "Play journey" : "Play forecast"
            }
            onClick={() => {
              if (current === end) seek(0);
              pick(null);
              setPlay(!play);
            }}
          >
            {play ? (
              <Pause fill="currentColor" />
            ) : current === end ? (
              <RotateCcw />
            ) : (
              <Play fill="currentColor" />
            )}
          </button>
          <div
            className="track"
            style={
              {
                "--progress": (100 * current) / end + "%",
              } as React.CSSProperties
            }
          >
            <input
              type="range"
              min={0}
              max={end}
              step={journey ? 1 : 900}
              value={current}
              aria-label={journey ? "Journey progress" : "Forecast hours"}
              aria-valuetext={
                journey ? duration(current) : fmt(current / 3600) + " hours"
              }
              onChange={(e) => seek(+e.target.value)}
            />
            <div className="ticks">
              {Array.from({ length: 9 }, (_, i) => (
                <button key={i} onClick={() => seek((i * end) / 8)}>
                  {journey
                    ? i === 0
                      ? "Start"
                      : i === 8
                        ? "End"
                        : duration((i * end) / 8)
                    : i === 0
                      ? "0h"
                      : "+" + 6 * i + "h"}
                </button>
              ))}
            </div>
          </div>
          <button
            className="next"
            aria-label={
              first < 0
                ? "No hazards"
                : journey && next < 0
                  ? "First hazard"
                  : "Next hazard"
            }
            disabled={first < 0}
            title={
              first < 0
                ? "No hazards"
                : journey && next < 0
                  ? "Back to first hazard"
                  : "Next hazard"
            }
            onClick={() => jump(journey ? nextIndex : first)}
          >
            <SkipForward />
          </button>
          <button
            className="speed"
            title="Change playback speed"
            aria-label={"Playback speed " + speed + "x"}
            onClick={() => setSpeed(speed === 4 ? 0.5 : speed * 2)}
          >
            {speed}×
          </button>
        </div>
      </div>
    </section>
  );
}
