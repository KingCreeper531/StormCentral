/**
 * Where everything stands on the radar's time bar: the scans, the next hour (our estimate) and the model's frames, one
 * after the other on one clock. Positions are parts of the bar's width (0 to 1), so nothing has to be measured to draw
 * it. Pure; components/radar/time-bar draws it.
 */

export type BarPartKind = "scans" | "estimate" | "model";

export interface BarPart {
  kind: BarPartKind;
  x0: number;
  x1: number;
}

/** One frame of the loop: the block people press, or drag across. */
export interface BarCell {
  /** Its index in the loop. */
  i: number;
  kind: BarPartKind;
  x0: number;
  x1: number;
  /** The time its block starts and ends at, epoch ms. */
  from: number;
  to: number;
}

export interface TimeBar {
  parts: BarPart[];
  cells: BarCell[];
  /** The hour after the newest scan when no frames of it can be played: drawn, not pressed. */
  hour: { x0: number; x1: number; from: number; to: number } | null;
}

/** What the bar needs of a radar frame. */
export interface BarFrame {
  time: number;
  forecast?: boolean;
  nowcast?: boolean;
}

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
/** Space between two parts. */
const GAP = 0.026;
/** An estimated frame covers ten minutes, a scan about five: twice as wide. */
const ESTIMATE_UNITS = 2;
/** The next hour, when it's only drawn. */
const HOUR_UNITS = 12;

function median(v: number[]): number {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  return s[s.length >> 1]!;
}

/** The usual time between two frames, for the first one's block. */
const usualStep = (times: number[], fallback: number) => median(times.slice(1).map((t, i) => t - times[i]!).filter((d) => d > 0)) || fallback;

/**
 * Lays the bar out. `hour`: also draw the next hour when the loop has no frames for it, because the bar
 * says there why there's no estimate. The model's frames may begin inside it. `now`: when the scans are old, or that hour
 * would be one that's over.
 */
export function layoutBar(frames: readonly BarFrame[], { hour = false, now }: { hour?: boolean; now?: number | null } = {}): TimeBar {
  const of = (kind: BarPartKind) => (f: BarFrame) => (f.nowcast ? "estimate" : f.forecast ? "model" : "scans") === kind;
  const index = frames.map((f, i) => ({ f, i }));
  const scans = index.filter(({ f }) => of("scans")(f));
  const ahead = index.filter(({ f }) => of("estimate")(f));
  const model = index.filter(({ f }) => of("model")(f));
  const drawHour = hour && !ahead.length && scans.length > 0;
  const groups = [
    { kind: "scans" as const, list: scans, units: scans.length, step: 5 * MINUTE_MS },
    { kind: "estimate" as const, list: ahead, units: ahead.length ? ahead.length * ESTIMATE_UNITS : drawHour ? HOUR_UNITS : 0, step: 10 * MINUTE_MS },
    { kind: "model" as const, list: model, units: model.length, step: 30 * MINUTE_MS },
  ].filter((g) => g.units > 0);
  const units = groups.reduce((n, g) => n + g.units, 0);
  if (!units) return { parts: [], cells: [], hour: null };
  const room = 1 - GAP * (groups.length - 1);
  const newest = scans.at(-1)?.f.time ?? frames[0]!.time;

  const out: TimeBar = { parts: [], cells: [], hour: null };
  let x = 0;
  for (const g of groups) {
    const w = (g.units / units) * room;
    out.parts.push({ kind: g.kind, x0: x, x1: x + w });
    if (g.list.length) {
      const times = g.list.map(({ f }) => f.time);
      const before = times[0]! - usualStep(times, g.step);
      // The estimate goes on from the newest scan; a scan's and a model frame's block ends at its own time.
      const start = g.kind === "estimate" ? Math.min(newest, times[0]! - 1) : before;
      const each = w / g.list.length;
      g.list.forEach(({ f, i }, k) => out.cells.push({ i, kind: g.kind, x0: x + k * each, x1: x + (k + 1) * each, from: k ? times[k - 1]! : start, to: f.time }));
    } else {
      const from = now != null && now > newest ? now : newest;
      out.hour = { x0: x, x1: x + w, from, to: model.length ? Math.min(from + HOUR_MS, Math.max(from + 1, model[0]!.f.time - 1)) : from + HOUR_MS };
    }
    x += w + GAP;
  }
  return out;
}

const inside = (a: { x0: number; x1: number; from: number; to: number }, at: number) => a.x0 + (a.to > a.from ? (at - a.from) / (a.to - a.from) : 1) * (a.x1 - a.x0);

/** Where a moment stands on the bar, or null when it's before or after everything drawn. */
export function xOf(bar: TimeBar, at: number): number | null {
  const spans = [...bar.cells.filter((c) => c.kind === "scans"), ...bar.cells.filter((c) => c.kind === "estimate"), ...(bar.hour ? [bar.hour] : []), ...bar.cells.filter((c) => c.kind === "model")];
  const hit = spans.find((s) => at >= s.from && at <= s.to);
  if (hit) return inside(hit, at);
  // Between two parts (the model's first frame can come a little after the estimate ends).
  for (let i = 1; i < spans.length; i++) {
    const [a, b] = [spans[i - 1]!, spans[i]!];
    if (at > a.to && at < b.from) return (a.x1 + b.x0) / 2;
  }
  return null;
}

const momentIn = (a: { x0: number; x1: number; from: number; to: number }, x: number) => a.from + ((x - a.x0) / (a.x1 - a.x0)) * (a.to - a.from);
/** The frame to come that has this moment: the first that isn't over by then. */
const byTime = (bar: TimeBar, at: number): number | null => bar.cells.find((c) => c.kind !== "scans" && c.to >= at)?.i ?? null;

/** The newest scan on the bar. */
const newestScan = (bar: TimeBar): BarCell | undefined => bar.cells.findLast((c) => c.kind === "scans");

/**
 * The frame under a pointer at `x` (0 to 1): the nearest one, also from the gaps and beyond the ends. Around "Now"
 * (`x` there, and how far to each side) that's the newest scan: the scan is minutes old, so the line stands inside the
 * estimate's first block already, and whoever pulls to "Now" wants what the radar saw.
 */
export function frameAt(bar: TimeBar, x: number, now?: { x: number; hold: number } | null): number | null {
  const newest = newestScan(bar);
  // The empty hour begins later than the scan: that one is old, and nothing holds a pointer to it. An hour old or more, what
  // belongs to "Now" and the hour after it are the model's frames (`frameNow`).
  const moved = !!bar.hour && !!newest && bar.hour.from > newest.to;
  if (now && moved && bar.hour!.from - newest.to >= HOUR_MS && x > newest.x1 && x >= now.x - now.hold && x <= bar.hour!.x1) return byTime(bar, x < bar.hour!.x0 ? bar.hour!.from : momentIn(bar.hour!, x));
  const scan = moved ? undefined : now && newest;
  const next = bar.parts.find((p) => p.kind === "estimate");
  // Not where "Now" is farther on: then the scans are old, and the model's frames are what's there.
  // Of the block "Now" stands in a third stays in reach, and of the scan before the newest.
  const inside = now && bar.cells.find((c) => c.kind === "estimate" && now.x >= c.x0 && now.x < c.x1);
  const end = now && Math.min(now.x + now.hold, inside ? Math.max(now.x + now.hold / 4, inside.x1 - (inside.x1 - inside.x0) / 3) : Infinity);
  const before = scan && bar.cells.findLast((c) => c.x0 < scan.x0);
  const start = now && Math.max(now.x - now.hold, before ? Math.min(now.x - now.hold / 4, before.x0 + (before.x1 - before.x0) / 3) : 0);
  if (scan && now && now.x >= scan.x0 && now.x <= (next?.x1 ?? scan.x1) && x >= Math.min(scan.x0, start!) && x <= end!) return scan.i;
  let best: BarCell | null = null;
  let dist = Infinity;
  for (const c of bar.cells) {
    const d = x < c.x0 ? c.x0 - x : x > c.x1 ? x - c.x1 : 0;
    if (d < dist) {
      best = c;
      dist = d;
    }
  }
  return best ? best.i : null;
}

/**
 * The frame a press on the word "Now" goes to: the newest scan. Once that's an hour old or more (the device slept), what
 * the bar has for this time, as for a pull there: the model's frame. Null when it has none.
 */
export function frameNow(bar: TimeBar, now: number): number | null {
  const scan = newestScan(bar);
  return scan && now - scan.to < HOUR_MS ? scan.i : byTime(bar, now);
}

/* ---------- the words under it ---------- */

export interface AxisLabel {
  key: string;
  /** 0 to 1. */
  x: number;
  /** The longest first. */
  texts: readonly string[];
  /** Which part of the text stands at `x`. */
  align: "start" | "middle" | "end";
}
export interface PlacedLabel {
  key: string;
  text: string;
  /** Left edge, 0 to 1. */
  left: number;
}

/** A text's width in em when nobody measured it: digits and capitals are wider than most letters. */
const roughly = (text: string) => text.length * 0.58;
const SPACE_EM = 0.6;

/**
 * Puts the words where they belong and keeps them apart. The labels come in order of importance: as many as fit, the
 * important ones first, and then each as long as the others leave room for. `width` is the bar's, in em of the
 * labels' text, and so is what `measure` says of a text.
 */
export function placeLabels(labels: readonly AxisLabel[], width: number, measure: (text: string) => number = roughly): PlacedLabel[] {
  if (!(width > 0)) return [];
  let best: PlacedLabel[] = [];
  let bestScore = -1;
  // Every choice of long and short forms: two or three of at most eight labels, once per bar.
  const forms = labels.map(() => 0);
  for (;;) {
    const { placed, score } = place(labels, forms, width, measure);
    if (score > bestScore) [best, bestScore] = [placed, score];
    let i = labels.length - 1;
    while (i >= 0 && forms[i] === labels[i]!.texts.length - 1) forms[i--] = 0;
    if (i < 0) return best;
    forms[i]!++;
  }
}

function place(labels: readonly AxisLabel[], forms: readonly number[], width: number, measure: (text: string) => number) {
  const taken: { from: number; to: number }[] = [];
  const placed: PlacedLabel[] = [];
  let kept = 0;
  let letters = 0;
  labels.forEach((l, i) => {
    kept *= 2;
    const text = l.texts[forms[i]!]!;
    const w = measure(text);
    const at = l.x * width;
    const from = Math.max(0, Math.min(width - w, l.align === "start" ? at : l.align === "end" ? at - w : at - w / 2));
    const to = from + w;
    if (w > width || taken.some((t) => from < t.to + SPACE_EM && to > t.from - SPACE_EM)) return;
    taken.push({ from, to });
    placed.push({ key: l.key, text, left: from / width });
    kept += 1;
    letters += text.length;
  });
  return { placed, score: kept * 1000 + letters };
}
