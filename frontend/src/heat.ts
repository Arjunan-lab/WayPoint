import type { Grid, Weather } from "./model";
export type Layer = "Weather risk" | "Wind" | "Rain" | "Snow" | "Off";
export const layers: Layer[] = ["Weather risk", "Wind", "Rain", "Snow", "Off"];

// Continuous signal between the five class boundaries, for the heat surface only.
// Segment and route decisions always use the unrounded server observations.
function signal(v: number, limits: number[]) {
  let i = 0;
  while (i < limits.length && v >= limits[i]) i++;
  if (i === limits.length) return 4;
  const base = i ? limits[i - 1] : 0;
  return i + (v - base) / (limits[i] - base);
}
export function intensity(wx: Weather, layer: Layer, load: number) {
  if (!wx) return -1;
  const [wind, rain, snow] = wx;
  let w = signal(wind, [25, 35, 45, 55]);
  if (wind >= 45 && load > 30000) w = 4;
  else if (wind >= 35 && load > 40000) w = Math.min(3.98, w + 1);
  const r = signal(rain, [0.1, 0.25, 0.5, 1.000001]);
  const s = signal(snow, [0.5, 1, 2, 3.000001]);
  return layer === "Wind"
    ? w
    : layer === "Rain"
      ? r
      : layer === "Snow"
        ? s
        : Math.max(w, r, s);
}
const stops = [
  [0, 30, 189, 138, 0],
  [0.45, 30, 189, 138, 22],
  [0.7, 57, 209, 158, 65],
  [0.97, 74, 220, 135, 145],
  [1.05, 224, 222, 77, 134],
  [1.6, 249, 202, 53, 163],
  [2, 255, 157, 43, 171],
  [2.8, 254, 113, 38, 185],
  [3, 248, 69, 51, 180],
  [3.8, 222, 48, 81, 197],
  [4, 139, 43, 201, 194],
];
const palette = Array.from({ length: 401 }, (_, i) => {
  const v = i / 100;
  const j = Math.max(
    1,
    stops.findIndex((s) => s[0] >= v),
  );
  const a = stops[j - 1],
    b = stops[j],
    t = (v - a[0]) / (b[0] - a[0]);
  return a.slice(1).map((n, k) => Math.round(n + (b[k + 1] - n) * t));
});
function mix(a: number, b: number, t: number) {
  return a + t * (b - a);
}
export const mercator = (lat: number) =>
  Math.asinh(Math.tan((lat * Math.PI) / 180));
export function raster(grid: Grid, h: number, layer: Layer, load: number) {
  const canvas = document.createElement("canvas");
  const { cols, rows, bounds, frames } = grid;
  const w = (canvas.width = 456),
    height = (canvas.height = 252);
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(w, height);
  const l = Math.floor(h),
    r = Math.ceil(h);
  const values = frames[l].map((wx, i) => {
    const a = intensity(wx, layer, load),
      b = intensity(frames[r][i], layer, load);
    return a < 0 || b < 0 ? -1 : mix(a, b, h - l);
  });
  const top = mercator(bounds[3]),
    bottom = mercator(bounds[1]);
  for (let y = 0; y < height; y++) {
    const lat =
      (Math.atan(Math.sinh(mix(top, bottom, y / (height - 1)))) * 180) /
      Math.PI;
    const gy = Math.max(
      0,
      Math.min(
        rows - 1,
        ((bounds[3] - lat) / (bounds[3] - bounds[1])) * (rows - 1),
      ),
    );
    const j = Math.min(rows - 2, Math.floor(gy)),
      fy = gy - j;
    for (let x = 0; x < w; x++) {
      const gx = (x / (w - 1)) * (cols - 1),
        i = Math.min(cols - 2, Math.floor(gx)),
        k = j * cols + i,
        fx = gx - i;
      const a = values[k],
        b = values[k + 1],
        c = values[k + cols],
        d = values[k + cols + 1];
      if (Math.min(a, b, c, d) < 0) continue;
      const v = mix(mix(a, b, fx), mix(c, d, fx), fy);
      const p = palette[Math.max(0, Math.min(400, Math.round(v * 100)))];
      const idx = (y * w + x) * 4;
      image.data[idx] = p[0];
      image.data[idx + 1] = p[1];
      image.data[idx + 2] = p[2];
      image.data[idx + 3] =
        p[3] *
        Math.min(1, x / 40, y / 29, (height - y - 1) / 29, (w - x - 1) / 40);
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
