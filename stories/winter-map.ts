/**
 * Storm Central's own map of the Weather Prediction Center's winter storm severity index (WSSI). Its finished maps
 * can't be fetched for a past moment, and its map service only gives the shapes, so the map is drawn here, in the
 * index's own colors, and says who drew it and whose forecast it is.
 */
import { readFileSync } from "node:fs";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { ringsOf, stateShapes } from "./places";

/** The index's levels, lowest first, with the colors of its own legend. */
export const LEVELS = [
  { id: "WINTER WEATHER AREA", name: "Winter weather area", color: "#d2dfe7" },
  { id: "MINOR", name: "Minor impacts", color: "#faf5a3" },
  { id: "MODERATE", name: "Moderate impacts", color: "#f7962f" },
  { id: "MAJOR", name: "Major impacts", color: "#e61f26" },
  { id: "EXTREME", name: "Extreme impacts", color: "#7853a1" },
] as const;

/** One shape of a map service's answer. */
export type Severity<P = { impact?: string }> = Feature<Polygon | MultiPolygon, P>;

/** "06Z 2026/12/23" as a time. */
export function wpcTime(s: string | undefined): number | null {
  const m = /^(\d\d)Z (\d{4})\/(\d\d)\/(\d\d)$/.exec(s ?? "");
  return m ? Date.UTC(+m[2]!, +m[3]! - 1, +m[4]!, +m[1]!) : null;
}

const W = 1200;
const H = 800;
const TOP = 96;
const BOTTOM = 92;

/** The map projection of the National Weather Service's own maps (Albers, equal areas). Units of the Earth's radius. */
function albers(lon: number, lat: number): [number, number] {
  const rad = Math.PI / 180;
  const [p1, p2, p0, l0] = [29.5 * rad, 45.5 * rad, 37.5 * rad, -96 * rad];
  const n = (Math.sin(p1) + Math.sin(p2)) / 2;
  const c = Math.cos(p1) ** 2 + 2 * n * Math.sin(p1);
  const r = (phi: number) => Math.sqrt(c - 2 * n * Math.sin(phi)) / n;
  const angle = n * (lon * rad - l0);
  return [r(lat * rad) * Math.sin(angle), r(p0) - r(lat * rad) * Math.cos(angle)];
}
// The lower 48 fill the space between the title and the key.
const SCALE = (H - TOP - BOTTOM) / 0.462;
const MID = [-0.0065, 0.008] as const;
function place([lon, lat]: number[]): string {
  const [x, y] = albers(lon!, lat!);
  return `${(W / 2 + (x - MID[0]) * SCALE).toFixed(1)} ${(TOP + (H - TOP - BOTTOM) / 2 - (y - MID[1]) * SCALE).toFixed(1)}`;
}
const path = (g: Polygon | MultiPolygon) => ringsOf(g).map((ring) => `M${ring.map(place).join("L")}Z`).join("");

const clock = (ms: number) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric" }).format(ms);

let font: string | null = null;
const inter = () => (font ??= readFileSync("shorts/vendor/inter.woff2").toString("base64"));

/** The map as an SVG picture, 1200 by 800. */
export function winterMap(features: readonly Severity[], from: number, to: number): string {
  const states = [...stateShapes()].filter(([code]) => !["AK", "HI", "PR"].includes(code)).map(([, shape]) => path(shape)).join("");
  const areas = LEVELS.map(({ id, color }) => {
    const d = features.filter((f) => f.properties?.impact === id && f.geometry).map((f) => path(f.geometry)).join("");
    return d && `<path d="${d}" fill="${color}" fill-rule="evenodd"/>`;
  }).join("");
  const shown = LEVELS.filter(({ id }) => features.some((f) => f.properties?.impact === id));
  let x = 40;
  const key = shown
    .map(({ name, color }) => {
      const item = `<rect x="${x}" y="${H - 76}" width="26" height="26" rx="4" fill="${color}" stroke="#5c6066" stroke-width="1"/><text x="${x + 36}" y="${H - 56}" font-size="21">${name}</text>`;
      x += 36 + name.length * 11 + 34;
      return item;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<style>@font-face{font-family:Inter;src:url(data:font/woff2;base64,${inter()});font-weight:100 900}text{font-family:Inter,sans-serif;fill:#1b1e22}</style>
<rect width="${W}" height="${H}" fill="#ebe9e3"/>
<clipPath id="land"><path d="${states}"/></clipPath>
<path d="${states}" fill="#fff"/>
<g clip-path="url(#land)">${areas}</g>
<path d="${states}" fill="none" stroke="#5c6066" stroke-width="1.2" stroke-linejoin="round"/>
<text x="40" y="50" font-size="32" font-weight="650">Winter storm severity index</text>
<text x="40" y="82" font-size="21" style="fill:#43484f">${clock(from)} to ${clock(to)}, Eastern time</text>
${key}
<text x="40" y="${H - 18}" font-size="17" style="fill:#43484f">Map: Storm Central. Data: NOAA/NWS Weather Prediction Center.</text>
</svg>`;
}
