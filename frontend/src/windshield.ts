import { limit, type View } from "./drive";
import type { Weather } from "./model";

const rand = (v: number) => {
  const n = Math.sin(v * 86.53 + 89.4) * 49377;
  return n - Math.floor(n);
};
const tau = Math.PI * 2;
type Pixel = [number, number];

// Project each roadside object and road edge at truck eye level. All depth
// phases come from the trip distance so pause, reverse seeking and replay agree.
export function paintRoad(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  view: View,
  weather: Weather,
  title: string,
  road: string,
  hour: number,
) {
  const { center, distance, yaw } = view;
  const f = Math.max(w * 0.61, h * 0.69),
    cx = w * 0.5,
    line = h * 0.421,
    eye = 2.62;
  const rain = weather?.[1] ?? 0,
    snow = weather?.[2] ?? 0,
    wind = weather?.[0] ?? 0;
  const cloud = limit(rain * 2 + snow * 0.75 + Math.max(0, wind - 15) * 0.015);
  const night = limit((Math.abs(hour - 12) - 5.6) / 1.8);
  const sx = (x: number, z: number) => cx + ((x + center(z)) * f) / z;
  const sy = (y: number, z: number) => line + ((eye - y) * f) / z;
  const rect = (
    x: number,
    y: number,
    width: number,
    height: number,
    fill: string,
  ) => {
    c.fillStyle = fill;
    c.fillRect(x, y, width, height);
  };
  const poly = (fill: string, ...pts: Pixel[]) => {
    c.beginPath();
    for (const [x, y] of pts) c.lineTo(x, y);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  };
  const oval = (x: number, y: number, a: number, b: number, fill: string) => {
    c.beginPath();
    c.ellipse(x, y, a, b, 0, 0, tau);
    c.fillStyle = fill;
    c.fill();
  };
  function light(a: number, b: number, ...tones: string[]) {
    const gradient = c.createLinearGradient(0, a, 0, b);
    tones.forEach((tone, i) =>
      gradient.addColorStop(i / (tones.length - 1), tone),
    );
    c.fillStyle = gradient;
    c.fillRect(0, a, w, b - a);
  }
  light(0, line + 2, "#588fce", "#a1d2ee", "#fff4dc");
  c.globalAlpha = cloud;
  light(0, line + 2, "#536675", "#93a6b7", "#dce5e6");
  c.globalAlpha = 1;
  const pan = Math.sin((yaw * Math.PI) / 180) * w * 0.2;
  const sunX = cx + 0.3 * w - pan,
    sunY = line - h * 0.235;
  c.globalAlpha = (1 - cloud) * 0.85;
  oval(sunX, sunY, h * 0.04, h * 0.04, "#fffae7");
  c.globalAlpha = 0.65;
  // Side-lit banks of cloud at different depths
  for (let i = -3; i < 14; i++) {
    const x = (i + rand(i) * 0.75) * w * 0.1 - pan,
      y = (0.08 + 0.29 * rand(2 * i)) * h;
    const size = h * (0.025 + rand(i + 4) * 0.035);
    for (let j = -4; j <= 4; j++) {
      const r = size * (1 - Math.abs(j) / 5) * (0.42 + rand(j + i));
      oval(
        x + size * j * 0.6,
        y - r * 0.5,
        r * 1.6,
        r,
        cloud > 0.5 ? "#becbd1" : "#fffdf1",
      );
    }
    oval(x, y, size * 3, size * 0.2, cloud > 0.5 ? "#9eafba" : "#edf3f1");
  }
  c.globalAlpha = 1;
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    c.moveTo(0, line + 3);
    for (let x = 0; x < w + 7; x += 6) {
      const u = (x + pan) / h + i * 17;
      const noise =
        Math.sin(u * 8) +
        Math.sin(u * 16) * 0.52 +
        Math.sin(u * 38) * 0.32 +
        Math.sin(u * 83) * 0.15 +
        Math.sin(u * 290) * 0.065;
      const y = line - h * (0.09 - i * 0.022 + noise * (0.024 - i * 0.0054));
      c.lineTo(x, y);
    }
    c.lineTo(w, line + 4);
    c.fillStyle = ["#b5c9d1", "#92afbd", "#789b9e", "#567f7d"][i];
    c.fill();
  }
  light(line, h, "#8b9d71", "#a4ab6a", "#758951");
  // A continuous projected ribbon avoids gaps between adjacent segments.
  function ribbon(
    a: number,
    b: number,
    ya: number,
    yb: number,
    fill: string,
    z0 = 2,
    z1 = 370,
  ) {
    const pts: Pixel[] = [],
      other: Pixel[] = [];
    for (let z = z0; ; z = Math.min(z1, z + Math.min(5, 0.09 * z))) {
      pts.push([sx(a, z), sy(ya, z)]);
      other.push([sx(b, z), sy(yb, z)]);
      if (z >= z1) break;
    }
    poly(fill, ...pts, ...other.reverse());
  }
  ribbon(-25, -14, 0, 0, "#7d8384");
  ribbon(-24.7, -24.5, 0, 0, "#ebece6");
  ribbon(-14.5, -14.3, 0, 0, "#e7bc60");
  ribbon(-8.6, 5.4, 0, 0, "#b3b0a4");
  ribbon(-8.2, 5, 0, 0, "#7d8484");
  ribbon(-5.9, 2.1, 0, 0, "#596169");
  for (let k = -1; k <= 0; k++) {
    const x = k * 3.8;
    for (const t of [-1.04, 0.84])
      ribbon(x + t - 0.32, x + t + 0.32, 0, 0, "#404b551f");
  }
  ribbon(-5.88, -5.72, 0, 0, "#ffce53");
  ribbon(1.88, 2.04, 0, 0, "#fbfbf2");
  ribbon(2.22, 2.34, 0, 0, "#595f65");
  for (let j = Math.floor(distance / 11); j * 11 - distance < 350; j++) {
    const z = j * 11 - distance;
    if (z + 4 > 2) ribbon(-2, -1.82, 0, 0, "#fafaf2", Math.max(2, z), z + 4);
  }
  light(line, line + h * 0.13, "#d7e6ed73", "#fbf2df00");
  // Tree clusters, streetlights and reflectors have fixed world coordinates.
  function pine(x: number, y: number, q: number, id: number) {
    rect(x - 0.14 * q, y - 4 * q, 0.29 * q, 4 * q, "#4f5042");
    const green = ["#355c4f", "#264f4a", "#335b4c", "#345648"][id % 4];
    const sun = ["#739454", "#709264", "#84a066", "#5d8260"][id % 4];
    for (let k = 0; k < 4; k++) {
      const r = (1.76 - k * 0.33) * q,
        base = y - (0.9 + k * 1.12) * q;
      poly(
        green,
        [x - r, base],
        [x - 0.28 * r, base - 1.32 * r],
        [x, base - 2.12 * q],
        [x + 0.56 * r, base - 0.7 * r],
        [x + r, base],
        [x + 0.2 * r, base - 0.12 * q],
        [x, base + 0.16 * q],
      );
      poly(
        sun,
        [x, base - 2.12 * q],
        [x + r, base],
        [x + 0.32 * r, base - 0.28 * q],
        [x + 0.12 * r, base - 0.16 * q],
        [x + 0.31 * r, base - 0.75 * q],
      );
    }
  }
  function tree(x: number, y: number, q: number, id: number) {
    rect(x - 0.13 * q, y - 3.3 * q, 0.26 * q, 3.3 * q, "#675b48");
    const tones = ["#355b47", "#4f7548", "#739246", "#93ad50"];
    for (let k = 0; k < 10; k++) {
      const a = rand(k + id * 11) * tau;
      const r = (0.8 + rand(k * 83 + id) * 0.62) * q;
      const u = x + Math.cos(a) * q * 1.2,
        v = y - (3.7 - Math.sin(a) * 1.13) * q;
      const index =
        k < 3 ? 0 : Math.round(limit(0.95 + Math.cos(a) - Math.sin(a), 0, 2));
      oval(u, v, r, r, tones[index]);
      oval(u + r * 0.3, v - r * 0.39, r * 0.66, r * 0.6, tones[index + 1]);
    }
  }
  for (let j = Math.floor((distance + 360) / 5); j * 5 - distance >= 3; j--) {
    const z = j * 5 - distance,
      q = f / z;
    for (const side of [-1, 1]) {
      const id = j + (side === 1 ? 421 : 0);
      const x = sx((side === 1 ? 8 : 27) * side + side * rand(id) * 14, z);
      const size = q * (0.68 + rand(id + 1) * 1.25);
      if (x < -size * 3 || x > w + size * 3 || rand(id + 33) < 0.26) continue;
      const y = sy(0, z);
      oval(x - size * 1.3, y, size * 2.6, size * 0.24, "#354c3b45");
      if (rand(id + 14) > 0.44) pine(x, y, size, id);
      else tree(x, y, size, id);
    }
    if (j % 8 === 0) {
      const x = sx(-10.7, z),
        y = sy(0, z);
      rect(x - q * 0.06, y - 9 * q, q * 0.12, 9 * q, "#525f60");
      poly(
        "#525f60",
        [x, y - 8.7 * q],
        [x + 1.8 * q, y - 9.3 * q],
        [x + 2.2 * q, y - 9.3 * q],
        [x, y - 8.9 * q],
      );
      rect(x + 1.75 * q, y - 9.37 * q, q * 0.94, q * 0.17, "#3e4c53");
    }
  }
  for (const side of [-8, 4.75]) {
    for (let j = Math.floor((distance + 250) / 4); j * 4 - distance > 2; j--) {
      const z = j * 4 - distance,
        x = sx(side, z),
        q = f / z;
      rect(x - 0.07 * q, sy(0.81, z), 0.14 * q, 0.81 * q, "#576166");
      rect(x - 0.06 * q, sy(0.86, z), 0.08 * q, 0.81 * q, "#bec4c1");
      rect(
        x - 0.05 * q,
        sy(0.86, z),
        0.1 * q,
        0.11 * q,
        side < 0 ? "#f9be4b" : "#ffffff",
      );
    }
    ribbon(side, side, 0.44, 0.71, "#acb2b1");
    ribbon(side, side, 0.62, 0.67, "#edf0e8");
    ribbon(side, side, 0.44, 0.52, "#6b747b");
  }
  // A route identification sign is part of the illustration, not a turn instruction.
  const z = 46 - (distance % 275) + (distance % 275 > 42 ? 275 : 0);
  const unit = f / z,
    gantryX = sx(-1.8, z),
    gy = sy(6.6, z);
  for (const lateral of [-7.5, 4.1]) {
    rect(sx(lateral, z), gy - 0.2 * unit, 0.22 * unit, 6.8 * unit, "#697478");
    rect(sx(lateral, z), gy, 0.08 * unit, 6.6 * unit, "#c0c8c4");
  }
  rect(sx(-7.5, z), gy, 11.8 * unit, 0.26 * unit, "#667579");
  rect(sx(-7.5, z), gy, 11.8 * unit, 0.05 * unit, "#c9d0cd");
  c.save();
  c.translate(gantryX, gy);
  c.scale(unit, unit);
  rect(-3.86, -1.8, 7.72, 2.98, "#465a58");
  rect(-3.8, -1.8, 7.6, 2.9, "#f3faf0");
  rect(-3.73, -1.73, 7.46, 2.76, "#087553");
  c.textAlign = "center";
  c.fillStyle = "white";

  // Use large font metrics at a reduced transform to preserve text at all depths.
  c.scale(0.01, 0.01);
  c.font = "600 89px Arial";
  c.fillText(title, 0, -57, 680);
  c.font = "500 57px Arial";
  c.fillText(road, 0, 37, 610);
  c.restore();
  c.globalAlpha = cloud * 0.28;
  rect(0, 0, w, h, "#b4c8d0");
  c.globalAlpha = 1;
  if (night > 0) {
    c.globalAlpha = night * 0.78;
    rect(0, 0, w, h, "#051329");
    c.globalAlpha = night * 0.3;
    poly(
      "#ffe9b8",
      [cx - f * 0.52, h],
      [cx - f * 0.13, line + h * 0.09],
      [cx + f * 0.14, line + h * 0.09],
      [cx + f * 0.5, h],
    );
    c.globalAlpha = 1;
  }
  if (rain > 0.001 || snow > 0.001) {
    const count = Math.min(460, 40 + rain * 650 + snow * 160);
    c.strokeStyle = "#ecfaff8f";
    c.lineWidth = 1.3;
    c.beginPath();
    for (let i = 0; i < count; i++) {
      const v = (rand(i) + distance * (0.024 + rand(i + 9) * 0.04)) % 1;
      const u = (rand(i + 24) - 0.5) * w * (0.6 + v * 1.4);
      const x = cx + u - v * wind,
        y = v * h;
      if (snow > 0.001) oval(x, y, 1 + v * 2, 1 + v * 2, "#ffffffcc");
      else {
        c.moveTo(x, y);
        c.lineTo(x + u * 0.024 - wind * 0.085, y + v * 17 + 6);
      }
    }
    if (snow <= 0.001) c.stroke();
  }
  // Truck cabin, sloped A-pillars, hood, dashboard and steering rim.
  for (const side of [-1, 1]) {
    c.save();
    if (side === 1) {
      c.translate(w, 0);
      c.scale(-1, 1);
    }
    poly(
      "#1d2b36",
      [0, 0],
      [w * 0.064, 0],
      [w * 0.015, h * 0.45],
      [w * 0.028, h * 0.8],
      [w * 0.112, h],
      [0, h],
    );
    poly(
      "#43525e",
      [w * 0.067, 0],
      [w * 0.074, 0],
      [w * 0.027, h * 0.46],
      [w * 0.034, h * 0.8],
      [w * 0.014, h * 0.44],
    );
    poly("#101a24", [0, 0], [w * 0.033, 0], [0, h * 0.55]);
    c.restore();
  }
  c.beginPath();
  c.moveTo(0, h * 0.807);
  c.quadraticCurveTo(cx, h * 0.686, w, h * 0.807);
  c.lineTo(w, h);
  c.lineTo(0, h);
  c.fillStyle = "#90a9bb";
  c.fill();
  c.beginPath();
  c.moveTo(0, h * 0.764);
  c.quadraticCurveTo(cx, h * 0.81, w, h * 0.764);
  c.lineTo(w, h);
  c.lineTo(0, h);
  c.fillStyle = "#182433";
  c.fill();
  c.beginPath();
  c.moveTo(0, h * 0.776);
  c.quadraticCurveTo(cx, h * 0.826, w, h * 0.776);
  c.strokeStyle = "#52616d";
  c.lineWidth = 5;
  c.stroke();
  light(h * 0.817, h, "#22303e", "#101720", "#0b1017");
  const radius = Math.min(w * 0.41, h * 0.39);
  const wheelY = h * 0.71 + radius;
  for (const [stroke, width] of [
    ["#0a1018", 0.116],
    ["#3b4752", 0.095],
    ["#1a2430", 0.078],
  ] as const) {
    c.lineWidth = radius * width;
    c.beginPath();
    c.arc(cx, wheelY, radius, Math.PI, tau);
    c.strokeStyle = stroke;
    c.stroke();
  }
  c.save();
  c.translate(cx, wheelY);
  c.rotate(Math.atan2(center(48), 48) * 1.6);
  rect(
    -radius * 0.032,
    -radius * 1.05,
    radius * 0.064,
    radius * 0.1,
    "#adc5d7",
  );
  c.restore();
}
