import type {
  StyleSpecification,
  LayerSpecification,
  ExpressionSpecification,
} from "maplibre-gl";
function size(a: number, b: number, c: number): ExpressionSpecification {
  return ["interpolate", ["linear"], ["zoom"], 5, a, 8, b, 13, c];
}
const source = "open";
const line = (
  id: string,
  layer: string,
  color: string,
  width: ExpressionSpecification,
  classes: string[] = [],
  minzoom = 0,
): LayerSpecification => ({
  id,
  source,
  "source-layer": layer,
  type: "line",
  minzoom,
  ...(classes.length
    ? { filter: ["in", "class", ...classes] as ["in", string, ...string[]] }
    : {}),
  paint: { "line-color": color, "line-width": width },
});
const city = (
  id: string,
  cls: string,
  minzoom: number,
  amount: number,
): LayerSpecification => ({
  id,
  source,
  type: "symbol",
  "source-layer": "place",
  minzoom,
  filter: ["==", "class", cls],
  layout: {
    "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
    "text-size": size(amount - 1, amount + 1, amount + 4),
    "text-font": [cls === "city" ? "Noto Sans Bold" : "Noto Sans Regular"],
    "text-padding": cls === "town" ? 17 : 6,
    "symbol-sort-key": ["coalesce", ["get", "rank"], 20],
  },
  paint: {
    "text-color": cls === "city" ? "#687582" : "#6e7d84",
    "text-halo-width": 1.6,
    "text-halo-color": "#fdfdfd",
  },
});
export const style: StyleSpecification = {
  version: 8,
  sources: {
    open: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
  },
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  layers: [
    {
      id: "paper",
      type: "background",
      paint: { "background-color": "#f4f5f1" },
    },
    {
      id: "urban",
      source,
      type: "fill",
      "source-layer": "landuse",
      filter: ["in", "class", "residential", "commercial", "industrial"],
      paint: { "fill-color": "#e5e8e6" },
    },
    {
      id: "forest",
      source,
      type: "fill",
      "source-layer": "landcover",
      filter: ["in", "class", "wood", "grass"],
      paint: { "fill-color": "#d8ead6", "fill-opacity": 0.8 },
    },
    {
      id: "park",
      source,
      type: "fill",
      "source-layer": "park",
      paint: { "fill-color": "#d2e7cd", "fill-opacity": 0.6 },
    },
    {
      id: "lake",
      source,
      type: "fill",
      "source-layer": "water",
      paint: { "fill-color": "#bcdaeb" },
    },
    line("river", "waterway", "#bcdaeb", size(0.6, 1.1, 2)),
    line(
      "local",
      "transportation",
      "#fff",
      size(0, 0.4, 2),
      ["minor", "service", "tertiary"],
      8,
    ),
    line("main", "transportation", "#d6d8d4", size(0.5, 0.9, 3.7), [
      "primary",
      "secondary",
      "trunk",
    ]),
    line("main-light", "transportation", "#fff", size(0.24, 0.55, 3), [
      "primary",
      "secondary",
      "trunk",
    ]),
    line("freeway-case", "transportation", "#c9cfd0", size(1.3, 2.3, 6), [
      "motorway",
    ]),
    line("freeway", "transportation", "#fff", size(0.85, 1.45, 5), [
      "motorway",
    ]),
    {
      id: "states",
      type: "line",
      source,
      "source-layer": "boundary",
      filter: ["<=", "admin_level", 4],
      paint: {
        "line-width": 1.2,
        "line-dasharray": [5, 3],
        "line-color": "#bcc6cc",
      },
    },
    {
      id: "state",
      type: "symbol",
      source,
      "source-layer": "place",
      maxzoom: 8,
      filter: ["==", "class", "state"],
      layout: {
        "text-field": ["upcase", ["get", "name"]],
        "text-letter-spacing": 0.2,
        "text-font": ["Noto Sans Regular"],
        "text-size": 13,
        "text-padding": 13,
      },
      paint: {
        "text-color": "#899399",
        "text-halo-width": 1,
        "text-halo-color": "#fafafa",
      },
    },
    city("village", "village", 9, 11),
    city("town", "town", 7, 11),
    city("city", "city", 3, 12),
    {
      id: "street-label",
      type: "symbol",
      source,
      "source-layer": "transportation_name",
      minzoom: 10,
      layout: {
        "symbol-placement": "line",
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Regular"],
        "text-size": 11,
      },
      paint: {
        "text-color": "#66757e",
        "text-halo-color": "white",
        "text-halo-width": 1.5,
      },
    },
  ],
};
