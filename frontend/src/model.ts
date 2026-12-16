import { forecast } from "./forecast";

export type Place = { name: string; x: number; y: number; tz?: string };
export type Trip = {
  demo: boolean;
  origin: Place;
  destination: Place;
  departure: string;
  reference?: string;
  load: number;
  interval: number;
  zone: string;
};
export type Node = [number, number, number, number];
export type Weather = [number, number, number] | null;
export type Point = {
  x: number;
  y: number;
  mile: number;
  eta: number;
  span: number;
};
export type Route = {
  id: string;
  name: string;
  nodes: Node[];
  length: number;
  seconds: number;
  points: Point[];
};
export type Score = {
  miles: number[];
  unknown: number;
  average: number | null;
  peak: number;
  levels: number[];
  reasons: string[];
  eligible: boolean;
};
export type Decision = {
  scores: Score[];
  winner: number | null;
  reasons: string[];
};
export type Scenario = {
  delay: number;
  weather: Weather[][];
  bands: Decision[];
};
export type Grid = {
  cols: number;
  rows: number;
  bounds: [number, number, number, number];
  frames: Weather[][];
};
export type Plan = {
  routes: Route[];
  departure: number;
  provider: string;
  scenarios: Scenario[];
  grid: Grid;
  generated: number;
};
export type Snapshot = { trip: Trip; plan: Plan };
export const risks = ["Low", "Moderate", "High", "Severe", "No Travel"];
export const colors = ["#19ad74", "#e9b51c", "#f78029", "#e73e46", "#8529c6"];
export const color = (n: number) => colors[n] ?? "#778395";
export const risk = (n: number) => risks[n] ?? "Unknown";
export const band = (load: number) => +(load > 30000) + +(load > 40000);
export const fmt = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 1 });
export const whole = (n: number) => fmt(Math.round(n));
export const miles = (n: number) => (n > 0 && n < 0.05 ? "<0.1" : fmt(n));
export const duration = (seconds: number) => {
  const m = Math.round(seconds / 60);
  return m >= 60
    ? Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "m"
    : m + "m";
};
const formatters = new Map<string, Intl.DateTimeFormat>();
export function when(
  t: number,
  zone: string,
  mode: "clock" | "long" | "day" | "abbr" = "clock",
) {
  t = Math.round(t / 60) * 60;
  const k = zone + mode;
  if (!formatters.has(k))
    formatters.set(
      k,
      new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        ...(mode === "long" || mode === "day"
          ? { month: "short", day: "numeric" }
          : {}),
        ...(mode === "abbr" ? { timeZoneName: "short" } : {}),
        ...(mode === "day" ? {} : { hour: "numeric", minute: "2-digit" }),
      }),
    );
  const formatter = formatters.get(k)!;
  if (mode === "abbr")
    return (
      formatter.formatToParts(t * 1000).find((p) => p.type === "timeZoneName")
        ?.value || zone
    );
  return formatter.format(t * 1000).replace(/\u202f/g, " ");
}
export const eta = (start: number, elapsed: number, zone: string) =>
  when(
    start + Math.round(elapsed / 60) * 60,
    zone,
    when(start, zone, "day") ===
      when(start + Math.round(elapsed / 60) * 60, zone, "day")
      ? "clock"
      : "long",
  );
export function dateField(t: number, zone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(t * 1000)
      .map((p) => [p.type, p.value]),
  );
  return (
    parts.year +
    "-" +
    parts.month +
    "-" +
    parts.day +
    "T" +
    parts.hour +
    ":" +
    parts.minute
  );
}
export function instant(str: string, zone: string) {
  const target = Date.parse(str + "Z") / 1000;
  if (!Number.isFinite(target)) throw Error("Enter a valid date and time.");
  let value = target;
  for (let i = 0; i < 3; i++)
    value += target - Date.parse(dateField(value, zone) + "Z") / 1000;
  if (dateField(value, zone) !== str)
    throw Error("That local time does not exist. Choose another time.");
  return new Date(value * 1000).toISOString();
}
export function sample(): Trip {
  const zone = "America/Chicago";
  let ts = Date.now() / 1000;
  let departure = instant(dateField(ts, zone).slice(0, 11) + "08:00", zone);
  if (Date.parse(departure) < Date.now())
    departure = instant(
      dateField(ts + 86400, zone).slice(0, 11) + "08:00",
      zone,
    );
  return {
    demo: true,
    origin: { name: "Chicago, IL", x: -87.6298, y: 41.8781, tz: zone },
    destination: {
      name: "Pittsburgh, PA",
      x: -79.9959,
      y: 40.4406,
      tz: "America/New_York",
    },
    departure,
    reference: departure,
    load: 32000,
    interval: 25,
    zone,
  };
}
export function bestWindow(plan: Plan, index: number, weight: number) {
  const key = (s: Scenario) => {
    const d = s.bands[band(weight)];
    const v = d.scores[index];
    return [v.miles[3], v.miles[2], v.average ?? Infinity, s.delay];
  };
  return plan.scenarios
    .filter(
      (s) => s.delay !== 15 && s.bands[band(weight)].scores[index].eligible,
    )
    .sort((a, b) => {
      const x = key(a),
        y = key(b);
      for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
      return 0;
    })[0];
}
export function truckAt(nodes: Node[], seconds: number): Node {
  let i = 1;
  while (i < nodes.length - 1 && nodes[i][3] < seconds) i++;
  const a = nodes[i - 1],
    b = nodes[i];
  const f = Math.min(1, Math.max(0, (seconds - a[3]) / (b[3] - a[3] || 1)));
  return a.map((v, j) => v + (b[j] - v) * f) as Node;
}
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, init);
  if (!r.headers.get("content-type")?.includes("json"))
    throw Error("The planner service is unavailable. Check the Django server.");
  const body = await r.json();
  if (!r.ok)
    throw Error(
      String(
        body.detail ||
          body.non_field_errors?.[0] ||
          Object.values(body)[0] ||
          "Request failed.",
      ),
    );
  return body;
}
export async function getPlan(
  trip: Trip,
  signal?: AbortSignal,
  refresh = false,
): Promise<Snapshot> {
  const cached =
    trip.demo && trip.interval === 25 && trip.departure === trip.reference;
  const submit = <T>(extra: object) =>
    request<T>("/api/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...trip, client_weather: !trip.demo, ...extra }),
      signal,
    });
  let plan = cached
    ? await request<Plan>("/demo.json", { signal })
    : await submit<Plan | { weather_request: string[] }>({ refresh });
  if ("weather_request" in plan) {
    const data = await forecast(plan.weather_request, refresh, signal);
    plan = await submit<Plan>({ refresh: false, forecast: data });
  }
  if (cached) {
    plan.departure = Date.parse(trip.departure) / 1000;
    plan.generated = Date.now() / 1000;
  }
  return { plan, trip };
}
