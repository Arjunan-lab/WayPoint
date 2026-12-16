import type { Node, Route } from "./model";
const RAD = Math.PI / 180;
export const limit = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const compass = (degrees: number) =>
  ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(degrees / 45) % 8];

// The inset uses real geographic coordinates. The windshield is a scaled ribbon
// aligned to smoothed tangents so compressed playback won't snap at junctions.
function pathAt(nodes: Node[], mile: number) {
  let lo = 0,
    hi = nodes.length - 1;
  while (hi > lo + 1) {
    const mid = (lo + hi) >> 1;
    if (nodes[mid][2] < mile) lo = mid;
    else hi = mid;
  }
  const a = nodes[lo],
    b = nodes[hi],
    t = limit((mile - a[2]) / (b[2] - a[2] || 1));
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[3] + (b[3] - a[3]) * t,
  ];
}
export function heading(nodes: Node[], mile: number, range = 0.4) {
  const a = pathAt(nodes, mile - range),
    b = pathAt(nodes, mile + range);
  const x = (b[0] - a[0]) * Math.cos((a[1] + b[1]) * 0.5 * RAD);
  return (Math.atan2(x, b[1] - a[1]) / RAD + 360) % 360;
}
export function headingDelta(from: number, to: number) {
  return ((((to - from) % 360) + 540) % 360) - 180;
}
export type View = ReturnType<typeof driveFrame>;
export function driveFrame(route: Route, position: Node) {
  const { nodes, length } = route;
  const mile = position[2],
    before = pathAt(nodes, mile - 0.5),
    after = pathAt(nodes, mile + 0.5);
  const mph =
    mile >= length - 1e-6
      ? 0
      : Math.round(
          (3600 * (Math.min(mile + 0.5, length) - Math.max(mile - 0.5, 0))) /
            Math.max(1, after[2] - before[2]),
        );
  const scale = 6,
    distance = mile * scale,
    bearing = heading(nodes, mile);
  const smoothing = Math.min(4, Math.max(0.08, length / 7));
  const yaw = heading(nodes, mile, smoothing);
  const step = 6;
  const offset = [0];
  let slope = 0;
  for (let i = 1; i <= 64; i++) {
    const future = heading(
      nodes,
      Math.min(length, mile + ((i - 0.5) * step) / scale),
      smoothing,
    );
    const turn = headingDelta(yaw, future) * RAD;
    // Low-pass and bound the apparent steering angle in a compressed landscape.
    slope += 0.14 * (0.52 * Math.tanh(1.4 * turn) - slope);
    offset.push(offset[i - 1] + step * slope);
  }
  function center(z: number) {
    const n = limit(z / step, 0, offset.length - 1);
    const i = Math.min(offset.length - 2, Math.floor(n));
    return offset[i] + (offset[i + 1] - offset[i]) * (n - i);
  }
  return { distance, bearing, yaw, mph, center };
}
