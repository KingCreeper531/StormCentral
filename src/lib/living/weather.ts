/**
 * Where the living ground gives way at once, before the next picture of the radar says so: warned areas and tracked
 * storms. Snow squalls and thunderstorms form within minutes, and light radar colors are hard to see on snow.
 */
import type { StormCell } from "../feeds/storm-cells";
import type { WeatherAlert } from "../api/types";
import { BOTTOM, heightFor, LEFT, mercatorX, mercatorY, RIGHT, TOP } from "./area";

/** Those of storms that form within minutes. A river's flood goes on for days, often under a clear sky. */
const EVENTS = /^(Snow Squall|Severe Thunderstorm|Tornado|Flash Flood|Special Marine|Extreme Wind|Dust Storm) Warning$/;
const WIDTH = 512;
const HEIGHT = heightFor(WIDTH);
/** Around a tracked storm, and beyond the edge of a warned area. */
const CELL_KM = 45;
const EDGE_KM = 25;

export interface Spot {
  x: number;
  y: number;
  /** Pixels. */
  reach: number;
}
export interface Weather {
  rings: { points: [x: number, y: number][]; reach: number }[];
  spots: Spot[];
}

const px = (lon: number, lat: number): [number, number] => [((mercatorX(lon) - LEFT) / (RIGHT - LEFT)) * WIDTH, ((mercatorY(lat) - TOP) / (BOTTOM - TOP)) * HEIGHT];
const pixels = (km: number, lat: number) => (km / (40_075 * Math.cos((lat * Math.PI) / 180) * (RIGHT - LEFT))) * WIDTH;

/** What there is to draw, in the picture's pixels. */
export function weatherOf(alerts: readonly WeatherAlert[], cells: readonly Pick<StormCell, "lat" | "lon">[]): Weather {
  const rings = alerts
    .filter((a) => a.geometry && EVENTS.test(a.event))
    .flatMap((a) => (a.geometry!.type === "Polygon" ? [a.geometry!.coordinates] : a.geometry!.coordinates).map((p) => p[0]!))
    .filter((r) => r.length > 2)
    .map((r) => ({ points: r.map(([lon, lat]) => px(lon!, lat!)), reach: pixels(EDGE_KM, r[0]![1]!) }));
  const spots = cells.map((c): Spot => {
    const [x, y] = px(c.lon, c.lat);
    return { x, y, reach: pixels(CELL_KM, c.lat) };
  });
  return { rings, spots };
}

/** Drawn soft-edged. Null: nothing there, or this browser can't. */
export async function weatherPicture({ rings, spots }: Weather): Promise<ImageBitmap | null> {
  if (!rings.length && !spots.length) return null;
  try {
    const canvas = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT });
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#000";
    c.fillRect(0, 0, WIDTH, HEIGHT);
    // The lighter one wins: soft edges on each other never add up to less.
    c.globalCompositeOperation = "lighten";
    c.lineJoin = "round";
    for (const { points, reach } of rings) {
      c.beginPath();
      points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
      for (const [share, gray] of [[2.4, 90], [1.7, 170], [1, 255]] as const) {
        c.strokeStyle = c.fillStyle = `rgb(${gray},${gray},${gray})`;
        c.lineWidth = 2 * reach * share;
        c.stroke();
      }
      c.fill();
    }
    for (const { x, y, reach } of spots) {
      const g = c.createRadialGradient(x, y, reach * 0.6, x, y, reach * 1.6);
      g.addColorStop(0, "#fff");
      g.addColorStop(1, "#000");
      c.fillStyle = g;
      c.fillRect(x - reach * 1.6, y - reach * 1.6, reach * 3.2, reach * 3.2);
    }
    return await createImageBitmap(canvas);
  } catch {
    return null;
  }
}
