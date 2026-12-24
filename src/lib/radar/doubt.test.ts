import { expect, it } from "vitest";
import { markDoubt, piecesOf } from "./doubt";
import { advectFrames, echoIntensity, motionAround, motionOn, UNKNOWN } from "./nowcast";

// The three cases in which one motion for the whole map leaves a storm out: a map in a wide picture, made-up rain.
const PIXEL_KM = 1.5;
const [W, H] = [270, 340];
/** The map with its margin: 120 km wide, or 60. */
const WIDE = { x: 82, y: 63, w: 104, h: 214 };
const CLOSE = { x: 109, y: 113, w: 52, h: 114 };
const GAP = 15;
const S = Math.SQRT1_2;

/** Whether it rains `x` km east and `y` km south of the place, `min` minutes after the older scan. */
type Rain = (x: number, y: number, min: number) => number;
const uneven = (x: number, y: number) => Math.sin(x * 0.7) * Math.cos(y * 0.6) + 0.5 * Math.sin(x * 0.31 + y * 0.43);
/** A storm at (cx, cy) in the older scan, `rx` × `ry` big, on its way at (vx, vy) km/h. */
const storm = (cx: number, cy: number, rx: number, ry: number, vx: number, vy: number): Rain => (x, y, min) => {
  const [a, b] = [x - cx - (vx * min) / 60, y - cy - (vy * min) / 60];
  const r = Math.hypot(a / rx, b / ry) + 0.12 * uneven(a, b);
  return r < 1 ? 1 + 3 * (1 - r) + 0.5 * uneven(a, b) : 0;
};
const all = (...r: Rain[]): Rain => (x, y, min) => Math.max(...r.map((f) => f(x, y, min)));
const COLORS = [0xffe65028, 0xffc8c814, 0xff28c814, 0xff1ee6f0];

function scan(rain: Rain, min: number, { x: x0, y: y0, w, h } = { x: 0, y: 0, w: W, h: H }) {
  const out = new Uint32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = rain(Math.round((x + x0 + 0.5 - W / 2) * PIXEL_KM), Math.round((y + y0 + 0.5 - H / 2) * PIXEL_KM), min);
      if (v > 0) out[y * w + x] = COLORS[v > 3 ? 3 : v > 2 ? 2 : v > 1.3 ? 1 : 0]!;
    }
  return new Uint8ClampedArray(out.buffer);
}

/** Of the rain that really falls on the map 10 … 60 minutes on: the share the estimate has, the share it stripes, and the stripes' share of the map. */
function estimate(rain: Rain, OWN = WIDE) {
  const PLACE = { left: -OWN.x, top: -OWN.y, px: 1, py: 1 };
  const [older, newer] = [scan(rain, 0), scan(rain, GAP)];
  const [a, b] = [older, newer].map((p) => echoIntensity(p, W, H)) as [Float32Array, Float32Array];
  const m = motionAround(a, b, W, H, OWN, 2, { pixelKm: PIXEL_KM })!;
  const pieces = piecesOf(a, b, newer, W, H, m, { pixelKm: PIXEL_KM, gapMin: GAP, place: PLACE });
  const frames = advectFrames(scan(rain, GAP, OWN), OWN.w, OWN.h, motionOn(m, PLACE), 6, 10 / GAP, () => 1, { around: { rgba: newer, w: W, h: H, ...PLACE }, outside: UNKNOWN });
  return [...frames].map((f, k) => {
    markDoubt(f, OWN.w, OWN.h, PIXEL_KM, pieces, ((k + 1) * 10) / GAP);
    const real = new Uint32Array(scan(rain, GAP + (k + 1) * 10, OWN).buffer);
    const px = new Uint32Array(f.buffer);
    let [rains, drawn, striped, stripes] = [0, 0, 0, 0];
    real.forEach((r, i) => {
      if (px[i] === UNKNOWN) stripes++;
      if (!r) return;
      rains++;
      if (px[i] === UNKNOWN) striped++;
      else if (px[i]) drawn++;
    });
    return { drawn: rains ? drawn / rains : 1, striped: rains ? striped / rains : 0, stripes: stripes / px.length };
  });
}
const most = (v: number[]) => Math.max(...v);

it("stripes where a storm gets to that goes against the others", () => {
  const f = estimate(all(storm(-28, -28, 9, 9, 40 * S, 40 * S), storm(25, 45, 9, 9, -25, -35)));
  expect(most(f.map((x) => x.striped))).toBeGreaterThan(0.2);
});

it("stripes where a line comes from beside a close map while its storms go another way", () => {
  const f = estimate(all(storm(5, -30, 9, 9, 0, 40), storm(12, 25, 8, 8, 0, 40), storm(-75, 0, 12, 130, 90, 0)), CLOSE);
  expect(most(f.map((x) => x.striped))).toBeGreaterThan(0.1);
});

it("has a small storm near a line far off, or stripes for it", () => {
  const f = estimate(all(storm(-31 * S, -31 * S, 4, 4, 40 * S, 40 * S), storm(-110, 0, 12, 130, 90 * S, -90 * S)));
  for (const x of f.slice(0, 4)) expect(x.drawn + x.striped).toBeGreaterThan(0.3);
});

it.each([
  ["rain all over", ((x, y, min) => 2.5 + uneven(x - min, y)) as Rain],
  ["one storm", storm(-28, -28, 9, 9, 28, 28)],
  ["a line alone", storm(-110, 0, 12, 130, 60, -60)],
  ["storms that go the same way", all(storm(-28, -28, 9, 9, 28, 28), storm(10, 30, 7, 12, 30, 25), storm(-60, 60, 10, 8, 26, 30))],
])("has no stripes in %s", (_, rain) => {
  for (const x of estimate(rain)) expect(x.stripes).toBeLessThan(0.005);
});
