/**
 * Rain and snow over the 3D map, on a canvas of its own: the map itself needn't be drawn again for it. A drop only falls
 * where NOAA's radar shows something at the very place on the ground below it (./radar-cut).
 */
import type { Map as MlMap } from "maplibre-gl";
import { fallingAt, HAIL, OLDEST_MS, SNOW, UNSURE, type RadarCut } from "./radar-cut";

const DROPS = 700;
const FRAME_MS = 1000 / 30;
/** The map moves faster than this, in pixels a second: they fade away, and come back when it's calm. */
const FAST = 500;
const EARTH_M = 40_075_016.7;

/** The same for each drop every time. */
const RANDOM = Float32Array.from({ length: DROPS * 4 }, (_, i) => {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
});

export interface Drops {
  /** `light`: the ground under them is light. */
  set: (cut: RadarCut | null, light: boolean) => void;
  /** A person's own button: what moves by itself for long has to have one. */
  pause: (on: boolean) => void;
  remove: () => void;
  /** Milliseconds of the last pictures, and how many drops were in the last one. */
  stats: () => { ms: number[]; drops: number };
}

/** `now`: the time on the map (epoch ms). `matrix`: from mercator coordinates to the screen (layers.ts). */
export function drops(map: MlMap, now: () => number, matrix: () => ArrayLike<number> | null): Drops {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  canvas.setAttribute("aria-hidden", "true");
  map.getCanvasContainer().after(canvas);
  const ctx = canvas.getContext("2d")!;
  let cut: RadarCut | null = null;
  let onLight = false;
  let raf = 0;
  let paused = false;
  let drawnAt = 0;
  let there = 1;
  let speed = 0;
  let before: { at: number; x: number; y: number; zoom: number; bearing: number } | null = null;
  const ms: number[] = [];
  let count = 0;

  const move = () => {
    const at = performance.now();
    const c = map.getCenter();
    const px = 512 * 2 ** map.getZoom();
    const me = { at, x: (c.lng / 360) * px, y: (Math.asinh(Math.tan((c.lat * Math.PI) / 180)) / Math.PI / 2) * px, zoom: map.getZoom(), bearing: map.getBearing() };
    if (before && at - before.at > 4) {
      const far = Math.hypot(me.x - before.x, me.y - before.y) + Math.abs(me.zoom - before.zoom) * 700 + Math.abs(((me.bearing - before.bearing + 540) % 360) - 180) * 8;
      speed = at - before.at < 400 ? (far / (at - before.at)) * 1000 : 0;
    }
    if (!before || at - before.at > 4) before = me;
  };

  const draw = (t: number) => {
    raf = 0;
    if (document.hidden || !cut || paused) return;
    if (now() - cut.time > OLDEST_MS) return clear();
    raf = requestAnimationFrame(draw);
    if (t - drawnAt < FRAME_MS - 2) return;
    const from = performance.now();
    const passed = Math.min(100, t - drawnAt);
    drawnAt = t;
    if (before && from - before.at > 150) speed = 0;
    there = Math.max(0, Math.min(1, there + ((speed > FAST ? -1 : 1) * passed) / (speed > FAST ? 120 : 400)));
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) [canvas.width, canvas.height] = [Math.round(w * dpr), Math.round(h * dpr)];
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    count = 0;
    const m = matrix();
    if (!m || !there) return;

    const c = map.getCenter();
    const perMeter = 1 / (EARTH_M * Math.cos((c.lat * Math.PI) / 180));
    const [cx, cy] = [c.lng / 360 + 0.5, (1 - Math.asinh(Math.tan((c.lat * Math.PI) / 180)) / Math.PI) / 2];
    // How far the viewer is from the map's middle. The box of drops is about as wide, between the two, and keeps its place on the ground.
    const away = (1.5 * h) / (512 * 2 ** map.getZoom()) / perMeter;
    const box = 2 ** Math.round(Math.log2(away * 0.95));
    const tall = box * 0.5;
    const bearing = (map.getBearing() * Math.PI) / 180;
    const nearer = away * Math.sin((map.getPitch() * Math.PI) / 180) * 0.3;
    const [ax, ay] = [cx / perMeter - Math.sin(bearing) * nearer, cy / perMeter + Math.cos(bearing) * nearer];
    const wrap = (v: number, middle: number) => middle - box / 2 + ((((v - middle + box / 2) % box) + box) % box);
    /** How far away the map's middle is, as the matrix counts it: what's nearer is drawn bigger. */
    const middle = m[3]! * cx + m[7]! * cy + m[15]!;
    const rain = new Path2D();
    const snow = new Path2D();
    for (let i = 0; i < DROPS; i++) {
      const [a, b, start, rare] = [RANDOM[i * 4]!, RANDOM[i * 4 + 1]!, RANDOM[i * 4 + 2]!, RANDOM[i * 4 + 3]!];
      const [x, y] = [wrap(a * box, ax), wrap(b * box, ay)];
      const [mx, my] = [x * perMeter, y * perMeter];
      const f = fallingAt(cut, (Math.atan(Math.sinh(Math.PI * (1 - 2 * my))) * 180) / Math.PI, (mx - 0.5) * 360, now());
      // Neither drops nor flakes where nobody knows which.
      if (!f || f.kind === UNSURE || rare > f.share) continue;
      const slow = f.kind === SNOW;
      const z = tall * (1 - ((start + t / (slow ? 7000 : 800) / (0.8 + rare * 0.4)) % 1));
      const sway = slow ? Math.sin(t / 900 + i) * box * 0.006 * perMeter : 0;
      const on = (up: number) => {
        const k = up * perMeter;
        const q = [0, 1, 3].map((j) => m[j]! * (mx + sway) + m[4 + j]! * my + m[8 + j]! * k + m[12 + j]!) as [number, number, number];
        return q[2] > 0 ? [((q[0] / q[2] + 1) / 2) * w, ((1 - q[1] / q[2]) / 2) * h, q[2]] as const : null;
      };
      const p = on(z);
      if (!p || p[0] < -5 || p[0] > w + 5 || p[1] < -20 || p[1] > h + 20) continue;
      count++;
      if (slow || f.kind === HAIL) {
        const r = (0.9 + rare * 0.6 + 1.1 * start) * Math.min(2.2, Math.max(0.7, middle / p[2]));
        snow.moveTo(p[0] + r, p[1]);
        snow.arc(p[0], p[1], r, 0, 7);
      } else {
        const q = on(z + box * 0.018);
        if (!q) continue;
        rain.moveTo(p[0], p[1]);
        rain.lineTo(q[0], q[1]);
      }
    }
    ctx.globalAlpha = there;
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = onLight ? "rgba(52,74,104,0.5)" : "rgba(190,208,235,0.45)";
    ctx.stroke(rain);
    ctx.fillStyle = "rgba(250,252,255,0.85)";
    if (onLight) {
      ctx.strokeStyle = "rgba(90,106,130,0.45)";
      ctx.lineWidth = 0.8;
      ctx.stroke(snow);
    }
    ctx.fill(snow);
    ms.push(performance.now() - from);
    if (ms.length > 300) ms.shift();
  };
  const clear = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    count = 0;
  };
  const start = () => {
    if (!raf && !document.hidden && cut && !paused) raf = requestAnimationFrame(draw);
  };
  map.on("move", move);
  document.addEventListener("visibilitychange", start);
  return {
    set: (c, light) => {
      [cut, onLight] = [c, light];
      if (!c) clear();
      start();
    },
    pause: (on) => {
      paused = on;
      if (on) clear();
      start();
    },
    remove: () => {
      cancelAnimationFrame(raf);
      map.off("move", move);
      document.removeEventListener("visibilitychange", start);
      canvas.remove();
    },
    stats: () => ({ ms: [...ms], drops: count }),
  };
}
