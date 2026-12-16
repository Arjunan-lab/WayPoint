import { useLayoutEffect, useRef } from "react";
import { compass, driveFrame } from "./drive";
import { paintRoad } from "./windshield";
import { dateField, whole, type Route, type Node, type Weather } from "./model";
import {
  Map as MapIcon,
  Navigation,
  PanelsTopLeft,
  ChevronDown,
  Wind,
  CloudRain,
  Snowflake,
} from "lucide-react";
type Props = {
  warning: string;
  follow: boolean;
  toggleFollow: () => void;
  route: Route;
  position: Node;
  wx: Weather;
  clock: number;
  zone: string;
  title: string;
  exit: () => void;
  compare: () => void;
  inspect: () => void;
  children: React.ReactNode;
};
export default function Driver({
  warning,
  follow,
  toggleFollow,
  route,
  position,
  wx,
  clock,
  zone,
  title,
  exit,
  compare,
  inspect,
  children,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = driveFrame(route, position);
  const local = dateField(clock, zone);
  const hour = Number(local.slice(11, 13)) + Number(local.slice(14, 16)) / 60;
  const latest = useRef(() => {});
  useLayoutEffect(() => {
    if (follow) {
      latest.current = () => {};
      return;
    }
    const el = canvas.current!,
      c = el.getContext("2d", { alpha: false })!;
    latest.current = () => {
      const w = el.clientWidth,
        h = el.clientHeight,
        ratio = Math.min(devicePixelRatio, 1.5);
      if (!w || !h) return;
      if (
        el.width !== Math.round(w * ratio) ||
        el.height !== Math.round(h * ratio)
      ) {
        el.width = Math.round(w * ratio);
        el.height = Math.round(h * ratio);
      }
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      paintRoad(c, w, h, view, wx, title, route.name, hour);
    };
    latest.current();
  });
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => latest.current());
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <canvas
        className="road"
        ref={canvas}
        aria-label={
          "First-person simulation on Route " + route.id + " toward " + title
        }
        data-mile={position[2].toFixed(3)}
        data-bearing={view.bearing.toFixed(1)}
      />
      <div className="driveHead">
        <div className="row">
          <button className="backMap" onClick={exit}>
            <MapIcon />
            Map view
          </button>
          <button className="switchRoute" onClick={compare}>
            Route {route.id}
            <ChevronDown />
          </button>
          <button className="switchLens" onClick={toggleFollow}>
            {follow ? <PanelsTopLeft /> : <Navigation />}
            {follow ? "Windshield" : "3D map"}
          </button>
        </div>
        <div className="tripReadout">
          <small>Driver view · Simulation</small>
          <h2>
            {position[3] >= route.seconds ? "Arrived in " : "To "}
            {title}
          </h2>
          <p>
            {whole(Math.max(0, route.length - position[2]))} mi left ·{" "}
            {compass(view.bearing)} · {whole(view.mph)} mph
          </p>
          {warning && <strong className="driveWarning">{warning}</strong>}
        </div>
      </div>
      <button
        className="weatherHUD"
        onClick={inspect}
        title="Inspect nearest checkpoint"
        aria-label="Inspect nearest checkpoint"
      >
        {children}
        {wx ? (
          <>
            <span>
              <Wind />
              {Math.round(wx[0])} mph
            </span>
            <span>
              <CloudRain />
              {Number(wx[1].toFixed(3))} in/h
            </span>
            <span>
              <Snowflake />
              {Number(wx[2].toFixed(3))} in/h
            </span>
          </>
        ) : (
          "Weather missing"
        )}
      </button>
    </>
  );
}
