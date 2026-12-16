import { useState, useRef, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ChartNoAxesCombined,
  Bookmark,
  CircleHelp,
  Plus,
  X,
  Menu,
  LoaderCircle,
  Radio,
  CloudSun,
} from "lucide-react";
import {
  sample,
  getPlan,
  band,
  type Snapshot,
  type Trip,
  when,
  fmt,
} from "./model";
import Side, { Compare } from "./Side";
import Journey, { type Selection } from "./Journey";
import { TripForm, Analysis, Guide, Points } from "./Panels";
import "./planner.css";
import "./forms.css";
import "./dashboard.css";

function Modal({
  title,
  children,
  close,
  wide,
}: {
  title: string;
  children: React.ReactNode;
  close: () => void;
  wide: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? "wide" : ""}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      aria-label={title}
    >
      <div className="dialoginner">
        <div className="dialogtitle row">
          <h2>{title}</h2>
          <div className="push" />
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
const key = "waypoint.saved.v1";
function savedTrips(): Trip[] {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]");
  } catch {
    return [];
  }
}
const titles: Record<string, string> = {
  new: "New trip",
  edit: "Edit trip",
  analysis: "Trip analysis",
  delay: "Trip analysis",
  saved: "Saved trips",
  guide: "Planner guide",
  points: "Weather checkpoints",
  menu: "Navigation",
  compare: "Compare routes",
};
export default function App() {
  const initial = useQuery({
    queryKey: ["demo"],
    queryFn: ({ signal }) => getPlan(sample(), signal),
    staleTime: Infinity,
  });
  const [live, setLive] = useState<Snapshot>();
  const data = live ?? initial.data;
  const [page, setPage] = useState("");
  const [chosen, setChosen] = useState<number | null>(null);
  const [focus, setFocus] = useState<Selection>(null);
  const [driver, setDriver] = useState(false);
  const [full, setFull] = useState(false);
  const [saved, setSaved] = useState(savedTrips);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [preset, setPreset] = useState<Trip>();
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    if (message) {
      const id = setTimeout(() => setMessage(""), 3500);
      return () => clearTimeout(id);
    }
  }, [message]);
  useEffect(() => {
    const exit = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !page) {
        if (focus) setFocus(null);
        else if (driver) setDriver(false);
        else setFull(false);
      }
    };
    window.addEventListener("keydown", exit);
    return () => window.removeEventListener("keydown", exit);
  }, [page, focus, driver]);
  const open = (name: string) => {
    setError("");
    setPreset(undefined);
    setPage(name);
  };
  const close = () => {
    controller.current?.abort();
    controller.current = null;
    setPending(false);
    open("");
  };
  async function run(next: Trip, refresh = false) {
    controller.current?.abort();
    const ctrl = new AbortController();
    controller.current = ctrl;
    setPending(true);
    setError("");
    try {
      const updated = await getPlan(next, ctrl.signal, refresh);
      if (!ctrl.signal.aborted) {
        setLive(updated);
        setFocus(null);
        setChosen(null);
        setFull(false);
        setDriver(false);
        open("");
      }
    } catch (e) {
      if (!ctrl.signal.aborted)
        setError(e instanceof Error ? e.message : "Unable to plan this trip.");
    } finally {
      if (controller.current === ctrl) {
        setPending(false);
        controller.current = null;
      }
    }
  }
  if (!data)
    return (
      <div className="loading">
        <img width="44" src="/waypoint.svg" />
        {initial.isError ? (
          <>
            <p>Could not open the sample trip.</p>
            <button onClick={() => initial.refetch()}>Try again</button>
          </>
        ) : (
          <span>Opening the route planner…</span>
        )}
      </div>
    );
  const { plan, trip } = data,
    decision = plan.scenarios[0].bands[band(trip.load)];
  const active = chosen ?? decision.winner ?? 0;
  const choose = (i: number) => {
    setChosen(i);
    setFocus(null);
  };
  const pick = (s: Selection) => {
    if (s) setChosen(s.i);
    setFocus(s);
  };
  const weight = (load: number) => {
    setLive({ plan, trip: { ...trip, load } });
    setChosen(null);
    setFocus(null);
  };
  const updateSaved = (trips: Trip[]) => {
    try {
      localStorage.setItem(key, JSON.stringify(trips));
      setSaved(trips);
    } catch {
      setError("This browser cannot store trips locally.");
    }
  };
  const index = saved.findIndex(
    (s) => JSON.stringify(s) === JSON.stringify(trip),
  );
  const save = () => {
    updateSaved(
      index < 0 ? [trip, ...saved] : saved.filter((_, i) => index !== i),
    );
    setMessage(index < 0 ? "Saved on this device" : "Removed from saved trips");
  };
  const shared = { ...data, active, decision, choose, pick };
  const nav = (
    <>
      <button onClick={() => open("analysis")}>
        <ChartNoAxesCombined />
        Trip analysis
      </button>
      <button onClick={() => open("saved")}>
        <Bookmark />
        Saved trips
      </button>
    </>
  );
  return (
    <>
      {!driver && (
        <header>
          <button
            aria-label="Open navigation"
            className="mobile"
            onClick={() => open("menu")}
          >
            <Menu />
          </button>
          <h1>
            <img src="/waypoint.svg" alt="" />
            Waypoint
          </h1>

          <button
            className="source"
            title="Data source and risk guide"
            onClick={() => open("guide")}
          >
            {trip.demo ? <CloudSun /> : <Radio />}
            {trip.demo ? "Demo trip" : "Live trip"}
          </button>
          <div className="push" />
          <nav>{nav}</nav>
          <button
            aria-label="Planner guide"
            className="help"
            onClick={() => open("guide")}
          >
            <CircleHelp />
          </button>
          <button className="primary" onClick={() => open("new")}>
            <Plus />
            New trip
          </button>
        </header>
      )}
      <main className={driver ? "driving" : full ? "full" : ""}>
        <Side
          key={plan.departure + trip.origin.name}
          {...shared}
          drive={() => setDriver(true)}
          saved={index >= 0}
          save={save}
          open={open}
          weight={weight}
          refresh={() => run(trip, true)}
        />
        <Journey
          key={plan.generated + "-" + plan.departure}
          {...shared}
          driver={driver}
          setDriver={setDriver}
          open={open}
          focus={focus}
          full={full}
          toggle={() => setFull(!full)}
          paused={!!page || pending}
        />
      </main>
      {message && (
        <div role="status" className="toast">
          {message}
        </div>
      )}
      {page ? (
        <Modal
          title={titles[page]}
          close={close}
          wide={["analysis", "delay", "points", "guide"].includes(page)}
        >
          {page === "compare" && (
            <Compare
              {...shared}
              open={open}
              choose={(i) => {
                choose(i);
                close();
              }}
              pick={(p) => {
                pick(p);
                close();
              }}
            />
          )}
          {page === "menu" && (
            <div className="mobilemenu">
              {nav}
              <button onClick={() => open("guide")}>
                <CircleHelp />
                Planner guide
              </button>
            </div>
          )}
          {(page === "edit" || page === "new") && (
            <TripForm
              source={preset ?? trip}
              fresh={page === "new"}
              run={run}
              pending={pending}
            />
          )}
          {(page === "analysis" || page === "delay") && (
            <Analysis
              {...shared}
              delayTab={page === "delay"}
              run={run}
              pending={pending}
            />
          )}
          {page === "points" && (
            <Points
              {...shared}
              inspect={(j) => {
                pick({ i: active, j });
                close();
              }}
            />
          )}
          {page === "guide" && <Guide demo={() => run(sample())} />}
          {page === "saved" && (
            <div className="savedlist">
              <p className="note">
                Saved on this device. Reopening a live trip retrieves a new
                forecast.
              </p>
              {!saved.length ? (
                <div className="empty">
                  <Bookmark />
                  <h3>No saved trips yet</h3>
                  <button
                    className="primary"
                    onClick={() => {
                      save();
                      close();
                    }}
                  >
                    Save current trip
                  </button>
                </div>
              ) : (
                saved.map((s, i) => (
                  <div className="saved row" key={i}>
                    <button
                      onClick={() => {
                        if (s.demo) run(s);
                        else {
                          open("edit");
                          setPreset(s);
                        }
                      }}
                    >
                      <strong>
                        {s.origin.name} → {s.destination.name}
                      </strong>
                      <p>
                        {s.demo ? "Demo" : "Live"} ·{" "}
                        {when(Date.parse(s.departure) / 1000, s.zone, "long")} ·{" "}
                        {fmt(s.load)} lb
                      </p>
                    </button>
                    <button
                      aria-label="Remove saved trip"
                      onClick={() =>
                        updateSaved(saved.filter((_, j) => i !== j))
                      }
                    >
                      <X />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
          {pending && (
            <div className="pending row" role="status">
              <LoaderCircle />
              Calculating routes and forecasts…
              <button className="link" onClick={close}>
                Cancel
              </button>
            </div>
          )}
          {error && (
            <p role="alert" className="notice">
              {error}
            </p>
          )}
        </Modal>
      ) : pending || error ? (
        <div className="toast row">
          {pending ? "Refreshing trip…" : error}
          <button onClick={close}>{pending ? "Cancel" : "Dismiss"}</button>
        </div>
      ) : null}
    </>
  );
}
