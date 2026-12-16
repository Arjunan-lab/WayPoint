import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useMemo,
  memo,
} from "react";
import { Map as GLMap, LngLatBounds, AttributionControl } from "maplibre-gl";
import {
  LocateFixed,
  Plus,
  Minus,
  Expand,
  Shrink,
  Layers3,
  ChevronDown,
  Check,
  Navigation,
  Flag,
} from "lucide-react";
import { heading } from "./drive";
import { style } from "./base";
import { raster, mercator, layers, type Layer } from "./heat";
import {
  type Snapshot,
  type Decision,
  truckAt,
  whole,
  when,
  duration,
  color,
  risks,
} from "./model";

type Props = Snapshot & {
  decision: Decision;
  active: number;
  time: number;
  journey: boolean;
  focus: number | null;
  choose: (i: number) => void;
  pick: (i: number, j: number) => void;
  full: boolean;
  driver: boolean;
  follow: boolean;
  toggle: () => void;
};
export const Atlas = memo(function Atlas(props: Props) {
  const {
    plan,
    trip,
    decision,
    active,
    time,
    journey,
    focus,
    pick,
    full,
    driver,
    follow,
    toggle,
    choose,
  } = props;
  const { routes, grid } = plan;
  const [layer, setLayer] = useState<Layer>("Weather risk");
  const [menu, setMenu] = useState(false);
  const [dots, setDots] = useState(true);
  const [all, setAll] = useState(false);
  const [opacity, setOpacity] = useState(61);
  const [failure, setFailure] = useState("");
  const host = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const map = useRef<GLMap | null>(null);
  const hud = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const gaps = useMemo(
    () => grid.frames.some((row) => row.some((v) => !v)),
    [grid],
  );
  const clock = Math.min(
    grid.frames.length - 1,
    Math.round((time / 3600) * 12) / 12,
  );
  const field = useMemo(
    () =>
      follow || layer === "Off" ? null : raster(grid, clock, layer, trip.load),
    [grid, clock, layer, trip.load, follow],
  );
  const followCamera = useRef<null | (() => void)>(null);
  const home = useRef<() => void>(() => {});
  const redraw = useRef<() => void>(() => {});
  // Prefer a unique part of each path for a callout, even on overlapping alternatives.
  const labelFractions = useMemo(
    () =>
      routes.map((r, i) => {
        let best = [0.32, 0.54, 0.72][i],
          value = -Infinity;
        for (let k = 4; k < 17; k++) {
          const f = k / 20,
            [x, y] = truckAt(r.nodes, r.seconds * f);
          const separation = Math.min(
            ...routes
              .filter((other) => other !== r)
              .map((other) => {
                let d = Infinity;
                for (const [u, v] of other.nodes)
                  d = Math.min(d, (u - x) ** 2 + (v - y) ** 2);
                return Math.sqrt(d);
              }),
          );
          const rank = separation - 0.012 * Math.abs(f - [0.32, 0.54, 0.72][i]);
          if (rank > value) {
            best = f;
            value = rank;
          }
        }
        return best;
      }),
    [routes],
  );
  const route = routes[active];
  const truck = journey ? truckAt(route.nodes, time) : null;
  // A checkpoint visit may have panned away from the rest of the road.
  // Refit only when the moving truck would leave the visible map.
  useEffect(() => {
    const m = map.current;
    if (driver || !m || !truck || focus !== null || m.isMoving()) return;
    const { x, y } = m.project([truck[0], truck[1]]);
    const el = m.getContainer();
    if (
      x < (el.clientWidth > 900 && !full ? 405 : 18) ||
      x > el.clientWidth - 18 ||
      y < 30 ||
      y > el.clientHeight - Math.min(el.clientHeight * 0.28, 120)
    ) {
      home.current();
    }
  }, [time, focus, active, journey]);

  useEffect(() => {
    if (!menu) return;
    const hide = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as HTMLElement)) setMenu(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setMenu(false);
      }
    };
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", hide);
    return () => {
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("keydown", escape);
    };
  }, [menu]);

  useLayoutEffect(() => {
    const el = host.current!;
    const bounds = new LngLatBounds();
    routes.forEach((r) => r.nodes.forEach((n) => bounds.extend([n[0], n[1]])));
    let m: GLMap;
    try {
      m = new GLMap({
        container: el,
        style,
        center: bounds.getCenter(),
        zoom: 5,
        attributionControl: false,
        dragRotate: false,
        touchPitch: false,
        pitchWithRotate: false,
        renderWorldCopies: false,
        maxPitch: 0,
        fadeDuration: 0,
      });
    } catch {
      setFailure(
        "WebGL is unavailable. Use a WebGL-capable browser for the map.",
      );
      return;
    }
    setFailure("");
    m.on("style.load", () => {
      const names = [trip.origin.name, trip.destination.name].map(
        (n) => n.split(",")[0],
      );
      for (const type of ["city", "town", "village"]) {
        m.setFilter(type, [
          "all",
          ["==", ["get", "class"], type],
          ["!", ["in", ["get", "name"], ["literal", names]]],
        ]);
      }
    });
    m.addControl(new AttributionControl(), "bottom-right");
    m.touchZoomRotate.disableRotation();
    m.keyboard.disableRotation();
    map.current = m;
    const draw = () => redraw.current();
    m.on("move", draw);
    m.on("error", () => {
      if (!m.isSourceLoaded("open"))
        setFailure("Base map unavailable. Route data is still visible.");
    });
    m.on("idle", () => {
      if (m.isSourceLoaded("open")) setFailure("");
    });
    const fit = () => {
      if (followCamera.current) {
        followCamera.current();
        return;
      }

      const sidePanel = el.closest("main")?.querySelector("aside");
      const hasSide =
        sidePanel &&
        getComputedStyle(sidePanel).position === "absolute" &&
        sidePanel.offsetWidth &&
        el.clientWidth > 900;
      const inset = !!el.closest(".driving");
      const phone = el.clientWidth < 620,
        y = el.clientHeight;
      const left = hasSide ? sidePanel.getBoundingClientRect().right : 0;
      const top = inset ? 24 : Math.min(phone ? 86 : 120, y * 0.27);
      const bottom = inset ? 29 : Math.min(phone ? 137 : 170, y * 0.34);
      const side = inset
        ? 25
        : Math.min((el.clientWidth - left) * 0.14, phone ? 54 : 134);
      if (el.clientWidth && y)
        m.fitBounds(bounds, {
          padding: { top, bottom, left: left + side, right: side },
          maxZoom: 13,
          duration: 0,
        });
      draw();
    };
    home.current = fit;
    const observer = new ResizeObserver(() => {
      m.resize();
      fit();
    });
    observer.observe(el);
    fit();
    return () => {
      observer.disconnect();
      m.remove();
      map.current = null;
    };
  }, [routes]);

  useLayoutEffect(() => {
    // Synchronize the camera's viewport before fitting after a layout switch.
    map.current?.resize();
    home.current();
  }, [full, driver]);
  useLayoutEffect(() => {
    const m = map.current;
    if (!m) return;
    m.getCanvas().tabIndex = driver ? -1 : 0;
    if (!driver || follow) return;
    const compact = () => {
      const toggle = m
        .getContainer()
        .querySelector<HTMLElement>(".maplibregl-compact-show summary");
      toggle?.click();
    };
    compact();
    m.once("idle", compact);
    return () => {
      m.off("idle", compact);
    };
  }, [driver, follow, routes]);
  // Use native projected geometry in heading-up mode. A flat Mercator overlay
  // cannot track the basemap correctly when the camera tilts or rotates.
  useLayoutEffect(() => {
    const m = map.current;
    if (!m || !follow) return;
    m.stop();
    m.setMaxPitch(70);
    const layers = ["corridor-outline", "corridor-blue", "corridor-samples"];
    const mount = () => {
      if (m.getSource("corridor")) return;
      m.addSource("corridor", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: {},
              geometry: {
                type: "LineString",
                coordinates: route.nodes.map((n) => [n[0], n[1]]),
              },
            },
            ...route.points.map((p, j) => ({
              type: "Feature" as const,
              properties: { fill: color(decision.scores[active].levels[j]) },
              geometry: { type: "Point" as const, coordinates: [p.x, p.y] },
            })),
          ],
        },
      });
      for (let i = 0; i < 2; i++)
        m.addLayer({
          id: layers[i],
          source: "corridor",
          type: "line",
          filter: ["==", "$type", "LineString"],
          layout: { "line-join": "round", "line-cap": "round" },
          paint: {
            "line-width": i ? 10 : 15,
            "line-color": i ? "#1e60e8" : "#ffffff",
          },
        });
      m.addLayer({
        id: layers[2],
        source: "corridor",
        type: "circle",
        filter: ["==", "$type", "Point"],
        paint: {
          "circle-radius": 6,
          "circle-color": ["get", "fill"],
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
        },
      });
    };
    if (m.isStyleLoaded() || m.getLayer("paper")) mount();
    else m.once("style.load", mount);
    return () => {
      m.off("style.load", mount);
      if (map.current !== m) return;
      followCamera.current = null;
      for (const id of [...layers].reverse())
        if (m.getLayer(id)) m.removeLayer(id);
      if (m.getSource("corridor")) m.removeSource("corridor");
      m.jumpTo({
        bearing: 0,
        pitch: 0,
        padding: { top: 0, bottom: 0, right: 0, left: 0 },
      });
      m.setMaxPitch(0);
      m.resize();
    };
  }, [route, active, decision, follow]);
  useLayoutEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!follow || !truck) return;
    const [lng, lat, mile] = truck;
    followCamera.current = () => {
      const el = m.getContainer();
      const turn = heading(route.nodes, mile, Math.min(2.1, route.length / 6));
      const top = Math.round(el.clientHeight * 0.26);
      m.jumpTo({
        center: [lng, lat],
        zoom: Math.max(10, Math.min(14, 10 + Math.log2(50 / route.length))),
        pitch: 61,
        bearing: turn,
        padding: { top, bottom: 0, left: 0, right: 0 },
      });
    };
    followCamera.current();
  }, [route, time, follow, journey]);

  useEffect(() => {
    if (driver || focus === null || !map.current) return;
    const p = route.points[focus];
    if (!p) return;
    const m = map.current,
      el = m.getContainer();
    m.easeTo({
      center: [p.x, p.y],
      offset: [
        el.clientWidth > 900 && !full ? 104 : 0,
        el.clientWidth > 900 ? 25 : 35,
      ],
      duration: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 0
        : 450,
    });
  }, [focus, route, driver]);

  const handle = useRef<(x: number, y: number, click: boolean) => void>(
    () => {},
  );
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    m.on("click", (e) => handle.current(e.point.x, e.point.y, true));
    m.on("mousemove", (e) => handle.current(e.point.x, e.point.y, false));
  }, [routes]);
  useLayoutEffect(() => {
    const m = map.current;
    if (!m) return;
    const el = canvas.current!,
      ctx = el.getContext("2d")!;
    if (follow) {
      redraw.current = () => {};
      handle.current = () => {};
      return;
    }
    redraw.current = () => {
      const width = el.clientWidth,
        height = el.clientHeight;
      if (!width || !height) return;
      const scale = Math.min(2, window.devicePixelRatio);
      if (
        el.width !== Math.round(width * scale) ||
        el.height !== Math.round(height * scale)
      ) {
        el.width = Math.round(width * scale);
        el.height = Math.round(height * scale);
      }
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const center = m.getCenter(),
        world = 512 * Math.pow(2, m.getZoom());
      const mid = mercator(center.lat);
      function pos(x: number, y: number): [number, number] {
        return [
          width / 2 + ((x - center.lng) * world) / 360,
          height / 2 + ((mid - mercator(y)) * world) / (2 * Math.PI),
        ];
      }
      if (field) {
        const [west, south, east, north] = grid.bounds,
          [x, y] = pos(west, north),
          [u, v] = pos(east, south);
        ctx.globalAlpha = opacity / 100;
        ctx.drawImage(field, x, y, u - x, v - y);
        ctx.globalAlpha = 1;
      }
      const order = routes
        .map((_, i) => i)
        .filter((i) => i !== active)
        .concat(active);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const paths = routes.map((r) => {
        const path = new Path2D();
        for (const [x, y] of r.nodes) path.lineTo(...pos(x, y));
        return path;
      });
      const small = width < 620;
      const circles = routes.map((r) => r.points.map((p) => pos(p.x, p.y)));
      function dot(
        x: number,
        y: number,
        rad: number,
        fill: string,
        stroke: string,
        border: number,
      ) {
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, 2 * Math.PI);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = border;
        ctx.stroke();
      }
      for (const i of order) {
        const sel = i === active,
          stroke = (driver ? 3.6 : small ? 4.2 : 6) * (sel ? 1 : 0.64);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = stroke + 3.4;
        ctx.stroke(paths[i]);
        ctx.strokeStyle = sel ? "#1e60e8" : "#929eab";
        ctx.lineWidth = stroke;
        ctx.stroke(paths[i]);
        if (dots && !driver && (all || sel))
          circles[i].forEach(([x, y], j) => {
            if (!j || j === circles[i].length - 1) return;
            const level = decision.scores[i].levels[j];
            const radius = (sel ? 4.7 : 3.9) * (small ? 0.72 : 1);
            if (sel && focus === j) dot(x, y, 12, "#ffffffce", "#1652d9", 2);
            dot(x, y, radius, color(level), "white", sel ? 2 : 1.45);
          });
      }
      function place(id: string, p: number[], offset: number) {
        const marker = hud.current?.querySelector<HTMLElement>(
          '[data-pin="' + id + '"]',
        );
        if (marker) {
          const [x, y] = pos(p[0], p[1]);
          marker.style.transform =
            "translate(" +
            Math.round(x) +
            "px," +
            Math.round(y + offset) +
            "px) translate(-50%,-50%)";
        }
      }
      const first = route.nodes[0],
        last = route.nodes.at(-1)!;
      place("origin", first, 0);
      place("destination", last, -13);
      const labels: [number, number][] = [];
      if (!driver)
        routes.forEach((r, i) => {
          const index = trip.demo ? [0.44, 0.49, 0.65][i] : labelFractions[i];
          const pin = truckAt(r.nodes, r.seconds * index);
          const a = truckAt(r.nodes, r.seconds * (index - 0.055)),
            b = truckAt(r.nodes, r.seconds * (index + 0.055));
          const vertical =
            !trip.demo && Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]);
          const offset = vertical ? (small ? 23 : 58) * (i === 2 ? -1 : 1) : 0;
          const lift = vertical
            ? 0
            : small
              ? i === 2
                ? 21
                : -20
              : i === 2
                ? 33
                : -36;
          const [x, y] = pos(pin[0], pin[1]);
          const gap = small ? 32 : 39;
          const dy =
            [0, -gap, gap, -gap * 2, gap * 2].find((d) => {
              const top = y + lift + d;
              return (
                top > 18 &&
                top < height - 18 &&
                labels.every(
                  ([u, v]) =>
                    Math.abs(u - x - offset) > (small ? 34 : 108) ||
                    Math.abs(v - top) >= gap,
                )
              );
            }) ?? 0;
          labels.push([x + offset, y + lift + dy]);
          place(
            String(i),
            [pin[0] + (offset * 360) / world, pin[1]],
            lift + dy,
          );
        });
      if (truck) place("truck", truck, 0);
      handle.current = (x, y, click) => {
        let closest = 15,
          target: [number, number] | undefined;
        for (const i of order) {
          if (dots && !driver && (all || i === active))
            circles[i].forEach(([u, v], j) => {
              const d = Math.hypot(x - u, y - v);
              if (d <= closest) {
                target = [i, j];
                closest = d;
              }
            });
        }
        if (!target) {
          ctx.lineWidth = 18;
          for (const i of order)
            if (ctx.isPointInStroke(paths[i], x * scale, y * scale))
              target = [i, -1];
        }
        m.getCanvas().style.cursor = target ? "pointer" : "";
        if (target && click) {
          const [i, j] = target;
          if (j < 0) choose(i);
          else pick(i, j);
        }
      };
    };
    redraw.current();
  });
  return (
    <>
      <div ref={host} className="map" aria-label="Road map and forecast" />
      <canvas aria-hidden="true" ref={canvas} className="overmap" />
      {follow && (
        <div className="vehicleArrow">
          <Navigation fill="currentColor" />
        </div>
      )}
      <div ref={hud} className="pins">
        <button
          className="origin"
          aria-label={"Origin " + trip.origin.name}
          data-pin="origin"
          onClick={() => pick(active, 0)}
        >
          <span>{trip.origin.name.split(",")[0]}</span>
        </button>
        <button
          className="destination"
          aria-label={"Destination " + trip.destination.name}
          data-pin="destination"
          onClick={() => pick(active, route.points.length - 1)}
        >
          <Flag size={15} fill="white" />
          <span>{trip.destination.name.split(",")[0]}</span>
        </button>
        {routes.map((r, i) => (
          <button
            key={i}
            data-pin={i}
            className={"callout " + (i === active ? "current" : "")}
            onClick={() => choose(i)}
            aria-label={"View route " + r.id}
            title={
              r.name +
              " · " +
              whole(r.length) +
              " mi · ETA " +
              when(plan.departure + r.seconds, trip.zone)
            }
          >
            {r.id}
            <span>{duration(r.seconds)}</span>
          </button>
        ))}
        {truck && (
          <div data-pin="truck" className="truck">
            <Navigation
              fill="currentColor"
              style={{
                transform:
                  "rotate(" + (heading(route.nodes, truck[2]) - 45) + "deg)",
              }}
            />
          </div>
        )}
      </div>
      {follow && failure && <div className="maperror">{failure}</div>}
      {!driver && (
        <>
          <div ref={panel} className="layerbox">
            <button
              aria-expanded={menu}
              className="float row"
              onClick={() => setMenu(!menu)}
            >
              <Layers3 />
              {layer === "Off" ? "Map layers" : layer}
              <ChevronDown />
            </button>
            {menu && (
              <div className="layerlist float">
                <h3>Weather layer</h3>
                {layers.map((name) => (
                  <button
                    className={layer === name ? "link" : ""}
                    key={name}
                    onClick={() => {
                      setLayer(name);
                      setMenu(false);
                    }}
                  >
                    {name}
                    {layer === name && <Check />}
                  </button>
                ))}
                <label>
                  Opacity
                  <input
                    type="range"
                    value={opacity}
                    onChange={(e) => setOpacity(Number(e.target.value))}
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={dots}
                    onChange={() => setDots(!dots)}
                  />{" "}
                  ETA checkpoints
                </label>
                {dots && (
                  <label>
                    <input
                      type="checkbox"
                      checked={all}
                      onChange={() => setAll(!all)}
                    />
                    All routes
                  </label>
                )}
              </div>
            )}
          </div>
          <div className="tools">
            <button
              className="float"
              aria-label={full ? "Exit full map" : "Expand map"}
              title="Toggle full map"
              onClick={toggle}
            >
              {full ? <Shrink /> : <Expand />}
            </button>
            <div className="float">
              <button
                aria-label="Zoom in"
                onClick={() => map.current?.zoomIn()}
              >
                <Plus />
              </button>
              <button
                aria-label="Zoom out"
                onClick={() => map.current?.zoomOut()}
              >
                <Minus />
              </button>
            </div>
            <button
              className="float"
              title="Fit all routes"
              aria-label="Fit all routes"
              onClick={() => home.current()}
            >
              <LocateFixed />
            </button>
          </div>
          {(failure || (layer !== "Off" && gaps)) && (
            <div className="maperror">
              {failure ||
                "Incomplete forecast. Some areas or hours lack readings."}
            </div>
          )}
          <div
            className={"legend float" + (menu ? " showkey" : "")}
            title="Dots represent checkpoint risk at ETA. The heatmap follows the forecast clock."
          >
            {risks.map((r, j) => (
              <span key={r}>
                <i style={{ background: color(j) }} />
                {r}
              </span>
            ))}
            {decision.scores.some((s) => s.unknown > 0) && (
              <span>
                <i style={{ background: color(-1) }} />
                Unknown
              </span>
            )}
          </div>
        </>
      )}
    </>
  );
});
