/**
 * The on-air picture as a list of flat shapes: 1920x1080 for a wide picture,
 * 1080x1920 for an upright one, and longer on one side for other windows. The
 * screen draws them as SVG (components/broadcast/air-graphics.tsx), an
 * exported video on a canvas (paint.ts), so both are the same picture. Pure:
 * the letters' widths come in through `measure`.
 *
 * What gives way when names are long: first the station's tag line, then the
 * letters get smaller, then a second line. The warning's end, the counts and
 * the radar's time never do.
 */
import { AIR } from "./kinds";
import type { Rect } from "./map-layout";
import type { AirLead, AirModel, AirTick, Run } from "./model";

/** The width of `text` in Geist at this size and weight, without letter spacing. */
export type Measure = (text: string, size: number, weight: number) => number;

export type AirShape = (
  | { t: "rect"; x: number; y: number; w: number; h: number; fill: string; alpha?: number; r?: number }
  /** `x` is the left edge and `y` the baseline; `w` the width it was measured at. */
  | { t: "text"; x: number; y: number; w: number; text: string; size: number; weight: number; fill: string; alpha?: number; spacing: number; halo?: { color: string; width: number } }
  /** `href`: the station's own; null: the app's icon. */
  | { t: "logo"; x: number; y: number; size: number; href: string | null }
  | { t: "shield"; x: number; y: number; size: number; fill: string }
  /** The ticker that scrolls: the shapes of one run, `run` wide, moving left through the box. */
  | { t: "scroll"; x: number; y: number; w: number; h: number; run: number; seconds: number; shapes: AirShape[] }
) & {
  /** Shapes that come and go together: the screen fades them in when this changes. */
  g?: string;
};

/** What a click on the picture is about. */
export type AirPartName = "sign" | "warning" | "own" | "station" | "place" | "counts" | "ticker" | "radar" | "clock" | "credit";

export interface AirLayout {
  /** The picture's size in its own pixels. */
  W: number;
  H: number;
  shapes: AirShape[];
  parts: { part: AirPartName; box: Rect }[];
  /** The part of the map the words leave free, for the view of the leading warning. */
  free: Rect;
  /** Everything the words cover, for the map's own labels. */
  taken: Rect[];
}

export interface AirFormat {
  W: number;
  H: number;
  tall: boolean;
  /** Picture pixels to window pixels. */
  k: number;
  /** An upright picture filling a phone's screen: how far the phone's own clock reaches into it, in picture pixels. */
  clear?: number;
  /** On a phone's screen: how far its camera, its round corners and its own bars reach in from the other sides, in picture pixels. */
  inset?: { left: number; right: number; bottom: number };
}

/** What an upright picture leaves free at the top anyway. */
const TOP_ROOM = 58;

/** Narrower than this (window pixels) a picture is upright unless it's much wider than high: the wide one's letters would be 5 to 8 pixels high. Beside the buttons of a phone held sideways. */
const NARROW_PX = 560;
/** As high as such a picture is at least: under all of its boxes there's still a map. */
const UPRIGHT_MIN = 1200;

/** The picture's size for a window or a video: the design's 1080 lines, or 1080 across for an upright one, and more beside or below for other shapes. */
export function airFormat(width: number, height: number, shape: "auto" | "wide" | "tall" = "auto"): AirFormat {
  const tall = shape === "auto" ? width / Math.max(1, height) < (width < NARROW_PX ? 1.4 : 0.8) : shape === "tall";
  const k = tall ? Math.min(width / 1080, shape === "auto" ? height / UPRIGHT_MIN : Infinity) : Math.min(width / 1920, height / 1080);
  return { W: width / k, H: height / k, tall, k };
}

// ── Letters ─────────────────────────────────────────────────────────────────

/** Geist's own ascent and descent: from the middle of a line down to the baseline. */
const BASELINE = 0.355;

interface Style {
  size: number;
  weight: number;
  spacing?: number;
}

/** A list of shapes being built, with the widths worked out on the way. */
class Pen {
  readonly shapes: AirShape[] = [];
  readonly parts: { part: AirPartName; box: Rect }[] = [];
  constructor(readonly measure: Measure) {}

  width(text: string, s: Style): number {
    return text ? this.measure(text, s.size, s.weight) + (s.spacing ?? 0) * text.length : 0;
  }
  rect(x: number, y: number, w: number, h: number, fill: string, o: { alpha?: number; r?: number } = {}) {
    if (w > 0 && h > 0) this.shapes.push({ t: "rect", x, y, w, h, fill, ...o });
  }
  /** One line of text in a line box `line` high from `top`; returns where it ends. */
  text(text: string, x: number, top: number, line: number, s: Style, fill: string, o: { alpha?: number; halo?: { color: string; width: number }; baseline?: number } = {}): number {
    if (!text) return x;
    const w = this.width(text, s);
    const { baseline, ...rest } = o;
    this.shapes.push({ t: "text", x, y: baseline ?? top + line / 2 + BASELINE * s.size, w, text, size: s.size, weight: s.weight, spacing: s.spacing ?? 0, fill, ...rest });
    return x + w;
  }
  /** The largest size, from `from` down to `min`, at which the text fits. */
  fit(text: string, max: number, from: number, min: number, s: Omit<Style, "size"> & { em?: number }): { style: Style; fits: boolean } {
    const at = (size: number): Style => ({ size, weight: s.weight, spacing: s.em != null ? s.em * size : s.spacing });
    let size = from;
    while (size > min && this.width(text, at(size)) > max) size--;
    return { style: at(size), fits: this.width(text, at(size)) <= max };
  }
  /** The text on at most `lines` lines, about equally long; the last one is cut off if even that isn't enough. */
  wrap(text: string, max: number, s: Style, lines = 2): string[] {
    const words = text.split(" ");
    if (this.width(text, s) <= max || words.length < 2) return [this.cut(text, max, s)];
    if (lines === 2) {
      let best: [string, string] | null = null;
      let least = Infinity;
      for (let i = 1; i < words.length; i++) {
        const pair: [string, string] = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
        const widest = Math.max(this.width(pair[0], s), this.width(pair[1], s));
        if (widest < least) [least, best] = [widest, pair];
      }
      if (best && least <= max) return best;
    }
    const out: string[] = [];
    let line = "";
    for (const [i, w] of words.entries()) {
      const next = line ? `${line} ${w}` : w;
      if (this.width(next, s) <= max || !line) line = next;
      else if (out.length === lines - 1) return [...out, this.cut(`${line} ${words.slice(i).join(" ")}`, max, s)];
      else {
        out.push(line);
        line = w;
      }
    }
    return [...out, this.cut(line, max, s)];
  }
  cut(text: string, max: number, s: Style): string {
    if (this.width(text, s) <= max) return text;
    let out = text;
    while (out.length > 1 && this.width(`${out.trimEnd()}…`, s) > max) out = out.slice(0, -1);
    return `${out.trimEnd()}…`;
  }
  /** Whatever `draw` adds belongs together under `key`. */
  group(key: string, draw: () => void) {
    const from = this.shapes.length;
    draw();
    for (const s of this.shapes.slice(from)) s.g = key;
  }
  part(part: AirPartName, x: number, y: number, w: number, h: number) {
    this.parts.push({ part, box: { x, y, w, h } });
  }
  add(o: Pen, dx: number, dy: number) {
    this.shapes.push(...o.shapes.map((s) => ({ ...s, x: s.x + dx, y: s.y + dy })));
    this.parts.push(...o.parts.map((p) => ({ ...p, box: { ...p.box, x: p.box.x + dx, y: p.box.y + dy } })));
  }
}

const widest = (pen: Pen, texts: readonly string[], s: Style) => texts.reduce((m, x) => Math.max(m, pen.width(x, s)), 0);

/** A line of runs, the bold ones heavier, with a gap between them. Returns its width; draws it when `x` is given. */
function runLine(pen: Pen, runs: readonly Run[], s: Style, bold: number, gap: number, ink: string, strong: string, at?: { x: number; top: number; line: number }): number {
  let w = 0;
  for (const [i, r] of runs.entries()) {
    const style = { ...s, weight: r.bold ? bold : s.weight };
    if (i) w += gap;
    if (at) pen.text(r.text, at.x + w, at.top, at.line, style, r.bold ? strong : ink);
    w += pen.width(r.text, style);
  }
  return w;
}

/** The runs on as many lines as they need, broken between words. */
function wrapRuns(pen: Pen, runs: readonly Run[], s: Style, bold: number, gap: number, max: number): Run[][] {
  const lines: Run[][] = [[]];
  for (const word of runs.flatMap((r) => r.text.split(" ").map((text) => ({ text, bold: r.bold })))) {
    const line = lines.at(-1)!;
    const last = line.at(-1);
    const next = last?.bold === word.bold ? [...line.slice(0, -1), { text: `${last.text} ${word.text}`, bold: word.bold }] : [...line, word];
    if (line.length && runLine(pen, next, s, bold, gap, "", "") > max) lines.push([word]);
    else lines[lines.length - 1] = next;
  }
  return lines;
}

/** Two sentences on one line. */
const joined = (a: readonly Run[], b: readonly Run[]): Run[] => [...a.map((r, i) => (i === a.length - 1 ? { ...r, text: `${r.text}.` } : r)), ...b];

// ── The warning's box ───────────────────────────────────────────────────────

const MARGIN = 96;
/** The box's width beside the radar's card, and at most without it. */
const BESIDE = 1484;
const ALONE = 1500;

/** "6:00 PM" → "6:00" and a smaller "PM"; "6:00 p. m." and "18:00" work too. A day ("tonight") stays whole. */
const splitTime = (time: string): [string, string] => {
  const m = /^(\d\S*)\s+(\D.*)$/.exec(time);
  return m ? [m[1]!, m[2]!] : [time, ""];
};

function source(pen: Pen, lead: AirLead, x: number, top: number, size: number, line: number, icon: number, max: number) {
  const ink = lead.colors.ink;
  let left = x;
  if (lead.official) {
    pen.shapes.push({ t: "shield", x, y: top + (line - icon) / 2, size: icon, fill: ink });
    left += icon + 13;
  }
  const s = pen.fit(lead.source, max - (left - x), size, 24, { weight: 650, spacing: -0.3 }).style;
  pen.text(lead.source, left, top, line, s, ink);
}

/** The bar with the time that's left, and the row that says what to do. Returns the height. */
function below(pen: Pen, lead: AirLead, y: number, w: number): number {
  const c = lead.colors;
  let h = 0;
  if (lead.pct != null) {
    pen.rect(0, y, w, 10, c.spent);
    pen.rect(0, y, (w * lead.pct) / 100, 10, c.ink);
    h += 10;
  }
  if (!lead.advice) return h;
  const max = w - MARGIN - 40;
  const { lead: first, rest } = lead.advice;
  const heavy = (size: number): Style => ({ size, weight: 800, spacing: -0.3 });
  const plain = (size: number): Style => ({ size, weight: 500, spacing: -0.3 });
  const gap = (size: number) => size * 0.25;
  const long = (size: number) => pen.width(first, heavy(size)) + gap(size) + pen.width(rest, plain(size));
  let size = 36;
  while (size > 27 && long(size) > max) size--;
  const top = y + h;
  if (long(size) <= max) {
    pen.rect(0, top, w, 65, c.action);
    const x = pen.text(first, MARGIN, top + 11, 41, heavy(size), c.ink);
    pen.text(rest, x + gap(size), top + 11, 41, plain(size), c.ink);
    return h + 65;
  }
  // Two lines: what comes first on the first.
  pen.rect(0, top, w, 104, c.action);
  const a = pen.fit(first, max, 36, 24, { weight: 800, spacing: -0.3 }).style;
  const b = pen.fit(rest, max, 34, 24, { weight: 500, spacing: -0.3 }).style;
  pen.text(first, MARGIN, top + 11, 41, a, c.ink);
  pen.text(rest, MARGIN, top + 52, 41, b, c.ink);
  return h + 104;
}

/** The places, in the first wording that fits on one line; `two`: on two lines rather than in a shorter wording, where there is height for it. */
function placesFit(pen: Pen, lead: AirLead, max: number, from: number, min: number, two: boolean): { lines: string[]; style: Style } {
  const em = -0.014;
  const small: Style = { size: min, weight: 620, spacing: em * min };
  // "10 more" stays in one piece.
  const places = lead.places.map((x) => x.replace(/(\d) /g, "$1\u00a0"));
  for (const text of places) {
    const { style, fits } = pen.fit(text, max, from, min, { weight: 620, em });
    if (fits) return { lines: [text], style };
    const lines = two ? pen.wrap(text, max, small) : [];
    if (lines.length && lines.join(" ") === text && lines.every((l) => pen.width(l, small) <= max)) return { lines, style: small };
  }
  const text = places.at(-1);
  return { lines: text ? pen.wrap(text, max, small) : [], style: small };
}

/** The box on a wide picture. `width` when the radar's card stands beside it; `pad` keeps the words off the picture's upper edge. */
function slab(measure: Measure, lead: AirLead, width: number | null, pad: number): { pen: Pen; w: number; h: number } {
  const pen = new Pen(measure);
  const body = new Pen(measure);
  const { colors: c, until, left } = lead;
  const most = width ?? ALONE;
  const label: Style = { size: 42, weight: 650, spacing: -0.4 };
  const [clock, half] = splitTime(until?.time ?? "");
  const big: Style = { size: 88, weight: 820, spacing: -2.2 };
  const small: Style = { size: 54, weight: 820, spacing: -0.5 };
  const timeW = until ? Math.max(pen.width(until.label, label), pen.width(clock, big) + (half ? 12 + pen.width(half, small) : 0), pen.width(left, label)) : 0;
  const columnW = until ? 3 + 40 + timeW + 52 : 0;
  const nameAt = (size: number): Style => ({ size, weight: 820, spacing: -0.026 * size });
  let y = 20 + pad;
  let w: number;

  // The name with the end beside it, when the whole list of places fits under the name in one line.
  const whole = lead.places[0] ?? "";
  if (pen.width(lead.name, nameAt(92)) <= most - columnW - 140 && pen.width(whole, { size: 42, weight: 620, spacing: -0.014 * 42 }) <= most - columnW - 140) {
    const room = most - columnW - MARGIN - 44;
    const name = pen.fit(lead.name, room, 118, 70, { weight: 820, em: -0.026 }).style;
    const { lines, style } = placesFit(pen, lead, room, 52, 42, false);
    const natural = Math.max(pen.width(lead.name, name), ...lines.map((l) => pen.width(l, style)), pen.width(lead.source, { size: 34, weight: 650, spacing: -0.3 }) + 44);
    w = width ?? Math.min(most, Math.ceil(MARGIN + natural + 44 + columnW));
    source(body, lead, MARGIN, y, 34, 38, 31, w - columnW - MARGIN - 44);
    y += 38 + 3;
    body.text(lead.name, MARGIN, y, 117, name, c.ink);
    y += 117 + 3;
    const line = lines.length > 1 ? style.size * 1.06 : 57;
    for (const l of lines) {
      body.text(l, MARGIN, y, line, style, c.ink);
      y += line;
    }
    y += 16;
    if (until) {
      const x = w - columnW;
      body.rect(x, 20 + pad, 3, y - 16 - 20 - pad, c.ink, { alpha: 0.45 });
      // Three lines, in the middle of the box's height.
      const rows = [44.5, ...(clock ? [90] : []), ...(left ? [44.5] : [])];
      let at = 20 + pad + (y - 36 - pad - rows.reduce((a, b) => a + b, 0)) / 2;
      body.text(until.label, x + 43, at, 44.5, label, c.ink);
      at += 44.5;
      if (clock) {
        const base = at + 45 + BASELINE * 88;
        const end = body.text(clock, x + 43, at, 90, big, c.ink, { baseline: base });
        body.text(half, end + 12, at, 90, small, c.ink, { baseline: base });
        at += 90;
      }
      body.text(left, x + 43, at, 44.5, label, c.ink);
    }
  } else {
    // A long name, or many places: the name gets the whole width, and the end moves beside the places, which have two lines there.
    w = most;
    y = 18 + pad;
    source(body, lead, MARGIN, y, 34, 38, 31, w - 140);
    y += 41;
    const name = pen.fit(lead.name, w - 140, 104, 66, { weight: 820, em: -0.026 }).style;
    const lineH = name.size * 0.99;
    body.text(lead.name, MARGIN, y, lineH, name, c.ink);
    y += lineH;
    const one = until ? [until.label, until.time].filter(Boolean).join(" ") : "";
    const oneStyle: Style = { size: 62, weight: 820, spacing: -1.6 };
    const endW = until ? 3 + 34 + Math.max(pen.width(one, oneStyle), pen.width(left, label)) + 44 : 0;
    const room = w - endW - 140;
    const { lines, style } = placesFit(pen, lead, room, 50, 44, true);
    const h = until ? 4 + 67 + (left ? 44.5 : 0) + 14 : 82;
    const line = style.size * (lines.length > 1 ? 1.08 : 1.1);
    const rowH = Math.max(h, lines.length * line + 24);
    let at = y + (rowH - 10 - lines.length * line) / 2;
    for (const l of lines) {
      body.text(l, MARGIN, at, line, style, c.ink);
      at += line;
    }
    if (until) {
      const x = w - endW;
      const top = y + (rowH - h) / 2 + 4;
      body.rect(x, top, 3, h - 18, c.ink, { alpha: 0.45 });
      body.text(one, x + 37, top, 67, oneStyle, c.ink);
      body.text(left, x + 37, top + 67, 44.5, label, c.ink);
    }
    y += rowH;
  }
  pen.rect(0, 0, w, y, c.slab);
  pen.add(body, 0, 0);
  y += below(pen, lead, y, w);
  pen.part("warning", 0, 0, w, y);
  return { pen, w, h: y };
}

// ── The strip's cells ───────────────────────────────────────────────────────

interface Cell {
  part: AirPartName;
  /** Its natural width, padding included. */
  w: number;
  /** Takes what the others leave. */
  grows?: boolean;
  fill?: string;
  draw: (pen: Pen, x: number, y: number, w: number) => void;
}

interface StripStyle {
  h: number;
  top: number;
  side: number;
  /** First and second line: letters and height. */
  a: number;
  aH: number;
  b: number;
  bH: number;
  em: number;
  logo: number;
  sign: number;
  signH: number;
  bar: { w: number; h: number };
}
const STRIP: StripStyle = { h: 134, top: 15, side: 34, a: 38, aH: 44, b: 29, bH: 38, em: 29, logo: 80, sign: 25, signH: 34, bar: { w: 200, h: 20 } };
/** Without a leading warning: a little smaller, so more of the map shows. */
const CALM: StripStyle = { h: 118, top: 13, side: 28, a: 34, aH: 40, b: 26, bH: 34, em: 26, logo: 72, sign: 23, signH: 31, bar: { w: 170, h: 18 } };
const TALL: StripStyle = { h: 120, top: 14, side: 30, a: 42, aH: 48, b: 32, bH: 42, em: 32, logo: 84, sign: 25, signH: 34, bar: { w: 160, h: 24 } };
/** The same with smaller letters, before the radar takes a row of its own from the map. */
const TALL_CLOSE: StripStyle = { ...TALL, side: 24, a: 37, b: 29, em: 27 };
const isTall = (st: StripStyle) => st.logo === TALL.logo;

const first = (st: StripStyle): Style => ({ size: st.a, weight: 720, spacing: -0.5 });
const second = (st: StripStyle): Style => ({ size: st.b, weight: 520 });

/** The station: logo, name, LIVE and the tag line, on its own colour. */
function stationCell(pen: Pen, m: AirModel, st: StripStyle, o: { pad: number; max: number; wrapW: number; live: AirModel["live"] }): Cell {
  const { name, tag, plate, logo } = m.station!;
  const live = o.live;
  const signStyle: Style = { size: st.sign, weight: 850, spacing: 0.3 };
  const signW = live ? pen.width(live.word, signStyle) + 20 : 0;
  const { style, fits } = pen.fit(name, o.max, st.a, Math.min(34, st.a), { weight: 720, spacing: -0.5 });
  const lines = fits ? [name] : pen.wrap(name, o.wrapW, { size: st.a > 40 ? 34 : 32, weight: 720, spacing: -0.5 });
  const nameStyle = fits ? style : { size: st.a > 40 ? 34 : 32, weight: 720, spacing: -0.5 };
  // The tag line is the first to give way.
  const tagW = pen.width(tag, second(st));
  const withTag = lines.length === 1 && tag && signW + (signW ? 14 : 0) + tagW <= o.max + 6;
  const wide = Math.max(...lines.map((l) => pen.width(l, nameStyle)), signW + (withTag ? (signW ? 14 : 0) + tagW : 0));
  return {
    part: "station",
    w: o.pad + st.logo + 20 + Math.ceil(wide) + st.side,
    fill: plate.fill,
    draw: (p, x, y, w) => {
      if (plate.mark) p.rect(x, y, w, 10, plate.mark);
      p.shapes.push({ t: "logo", x: x + o.pad, y: y + st.top + 1, size: st.logo, href: logo });
      const left = x + o.pad + st.logo + 20;
      const top = y + st.top;
      const row = (at: number) => {
        let l = left;
        // While the loop shows a forecast the cell keeps the width LIVE needs, so its neighbours don't move.
        if (live?.on) {
          p.rect(l, at + (st.bH - st.signH) / 2, signW, st.signH, plate.ink, { r: 5 });
          p.text(live.word, l + 10, at + (st.bH - st.signH) / 2, st.signH, signStyle, plate.fill);
          l += signW + 14;
        }
        if (withTag) p.text(tag, l, at, st.bH, second(st), plate.ink, { alpha: 0.86 });
      };
      if (lines.length === 1) {
        const alone = !live && !withTag;
        p.text(lines[0]!, left, alone ? top + st.bH / 2 : top, st.aH, nameStyle, plate.ink);
        row(top + st.aH);
        return;
      }
      const lineH = live ? 32 : 38;
      const small = live ? { ...nameStyle, size: 28 } : nameStyle;
      for (const [i, l] of lines.entries()) p.text(p.cut(l, o.wrapW, small), left, top + 2 + i * lineH, lineH, small, plate.ink);
      if (live) row(top + 2 + lines.length * lineH - 3);
    },
  };
}

/** The place and whether it has warnings. */
function placeCell(pen: Pen, m: AirModel, st: StripStyle): Cell {
  const { title, status, alarm } = m.place!;
  const line = second(st);
  const name = title ? pen.fit(title, 470, st.a, 27, { weight: 720, spacing: -0.5 }).style : first(st);
  const text = pen.cut(title, 470, name);
  const statusW = runLine(pen, status, line, 700, 7, AIR.soft, "#ffffff");
  return {
    part: "place",
    w: st.side * 2 + Math.ceil(Math.max(pen.width(text, name), statusW)) + 2,
    draw: (p, x, y) => {
      const top = y + st.top + (title ? 0 : st.aH / 2);
      p.text(text, x + st.side, top, st.aH, name, "#ffffff");
      runLine(p, status, line, 700, 7, alarm ? "#ffffff" : AIR.soft, "#ffffff", { x: x + st.side, top: top + (title ? st.aH : 0), line: st.bH });
    },
  };
}

/** The place in a box over the strip, where the strip has no room for it. `room`: how wide it can be. */
function placeBox(measure: Measure, m: AirModel, room: number): { pen: Pen; w: number; h: number } {
  const pen = new Pen(measure);
  const { title, status, across, alarm } = m.place!;
  const name = pen.fit(title, 1100, 56, 36, { weight: 760, em: -0.02 }).style;
  const text = pen.cut(title, 1100, name);
  const line: Style = { size: 36, weight: 560, spacing: -0.3 };
  const long = (r: readonly Run[]) => runLine(pen, r, line, 720, 9, "", "");
  const most = room - MARGIN - 48;
  const both = across ? joined(status, across) : status;
  // What's across the border on a line of its own where one isn't enough.
  const lines = across && long(both) > most ? [status, ...wrapRuns(pen, across, line, 720, 9, most)] : [both];
  const w = Math.ceil(MARGIN + Math.max(pen.width(text, name), ...lines.map(long)) + 48);
  const h = 18 + (title ? 64 : 0) + 44 * lines.length + 16;
  pen.rect(0, 0, w, h, AIR.navy);
  pen.rect(0, h - 2, w, 2, AIR.line);
  pen.text(text, MARGIN, 18, 64, name, "#ffffff");
  for (const [n, r] of lines.entries()) runLine(pen, r, line, 720, 9, alarm ? "#ffffff" : AIR.soft, "#ffffff", { x: MARGIN, top: (title ? 82 : 18) + 44 * n, line: 44 });
  pen.part("place", 0, 0, w, h);
  return { pen, w, h };
}

/** A small square of a warning's colour with a white edge. */
function square(p: Pen, x: number, y: number, size: number, color: string) {
  p.rect(x - 2, y - 2, size + 4, size + 4, "#ffffff");
  p.rect(x, y, size, size, color);
}

/** "U.S. warnings  3 Tornado  17 Severe  1 Flash flood". Returns its width; draws it when `at` is given. */
function countsLine(pen: Pen, m: AirModel, size: number, at?: { x: number; top: number; line: number }, o: { label?: boolean } = {}): number {
  const c = m.counts!;
  const s: Style = { size, weight: 560, spacing: -0.5 };
  const gap = size * 0.6;
  let w = 0;
  if (o.label !== false && c.label) {
    const ls: Style = { size: size * 0.8, weight: 560, spacing: -0.2 };
    if (at) pen.text(c.label, at.x, at.top, at.line, ls, AIR.soft);
    w += pen.width(c.label, ls) + gap * 0.6;
  }
  if (c.note) return w + runLine(pen, c.note, s, 800, 10, "#ffffff", "#ffffff", at && { ...at, x: at.x + w });
  for (const [i, item] of c.items.entries()) {
    if (i) w += gap;
    const sq = Math.round(size * 0.63);
    if (at) square(pen, at.x + w + 2, at.top + (at.line - sq) / 2, sq, item.color);
    w += sq + 14;
    w += runLine(pen, item.runs, s, 820, 10, "#ffffff", "#ffffff", at && { ...at, x: at.x + w });
  }
  return w;
}

/** The largest letters the counts fit in `room` with. They're never cut: four kinds at once with long station names get small ones. */
function countsSize(pen: Pen, m: AirModel, from: number, room: number): number {
  let size = from;
  while (size > 18 && countsLine(pen, m, size) > room) size--;
  return size;
}

/** One warning of the ticker in a row `max` wide: square, name, where and until when, and which one of how many at the end. */
function tickRow(p: Pen, tick: AirTick, look: AirModel["tickerLook"], x: number, top: number, line: number, max: number, from: number) {
  const draw = (size: number, text: string, cutTo?: number) => {
    const plain: Style = { size, weight: 520 };
    const heavy: Style = { size, weight: 720 };
    let l = x;
    if (look.label) l = p.text(look.label, l, top, line, { size, weight: 700 }, look.labelInk) + 16;
    if (tick.color) {
      square(p, l + 2, top + (line - 20) / 2, 20, tick.color);
      l += 38;
    }
    const name = cutTo != null ? p.cut(tick.name, Math.max(120, cutTo - (l - x)), heavy) : tick.name;
    l = p.text(name, l, top, line, heavy, look.ink);
    if (text) l = p.text(text, l + 14, top, line, plain, look.soft);
    if (tick.count) p.text(tick.count, x + max - p.width(tick.count, { size, weight: 600 }), top, line, { size, weight: 600 }, look.soft);
  };
  const need = (size: number, text: string) =>
    (look.label ? p.width(look.label, { size, weight: 700 }) + 16 : 0) + (tick.color ? 38 : 0) + p.width(tick.name, { size, weight: 720 }) + (text ? 14 + p.width(text, { size, weight: 520 }) : 0) + (tick.count ? 22 + p.width(tick.count, { size, weight: 600 }) : 0);
  for (const text of tick.texts) {
    let size = from;
    while (size > from - 5 && need(size, text) > max) size--;
    if (need(size, text) <= max) return draw(size, text);
  }
  const size = from - 5;
  draw(size, "", max - (tick.count ? 22 + p.width(tick.count, { size, weight: 600 }) : 0));
}

/** All the ticks in one long row, for the ticker that scrolls. */
function scrollShape(measure: Measure, m: AirModel, x: number, y: number, w: number, h: number, size: number): AirShape | null {
  if (m.ticker?.mode !== "scroll") return null;
  const look = m.tickerLook;
  const run = new Pen(measure);
  let l = 0;
  for (const tick of m.ticker.ticks) {
    if (tick.color) {
      square(run, l + 2, (h - 20) / 2, 20, tick.color);
      l += 38;
    }
    l = run.text(tick.name, l, 0, h, { size, weight: 720 }, look.ink);
    if (tick.texts[0]) l = run.text(tick.texts[0], l + 14, 0, h, { size, weight: 520 }, look.soft);
    l += 64;
  }
  return { t: "scroll", x, y, w, h, run: l, seconds: m.ticker.seconds, shapes: run.shapes };
}

function tickerInto(p: Pen, m: AirModel, x: number, top: number, line: number, max: number, size: number) {
  if (!m.ticker) return;
  if (m.ticker.mode === "one") {
    const { tick } = m.ticker;
    return p.group(`tick ${tick.key}`, () => tickRow(p, tick, m.tickerLook, x, top, line, max, size));
  }
  let l = x;
  if (m.tickerLook.label) l = p.text(m.tickerLook.label, l, top, line, { size, weight: 700 }, m.tickerLook.labelInk) + 20;
  const s = scrollShape(p.measure, m, l, top, x + max - l, line, size);
  if (s) p.shapes.push(s);
}

const tickSize = (m: AirModel, base: number) => base + (m.tickerLook.large ? 7 : 0);

/** The counts with the ticker under them. */
function middleCell(pen: Pen, m: AirModel, st: StripStyle): Cell {
  const size = tickSize(m, 29);
  return {
    part: "ticker",
    // The least it needs: everything in it can get smaller, down to the counts' smallest letters.
    w: st.side * 2 + Math.max(m.counts ? countsLine(pen, m, 28) : 0, 760),
    grows: true,
    draw: (p, x, y, w) => {
      const room = w - 2 * st.side;
      const left = x + st.side;
      if (m.tickerLook.fill) p.rect(x + 2, m.counts ? y + st.top + st.aH - 1 : y, w - 2, st.h - (m.counts ? st.top + st.aH - 1 : 0), m.tickerLook.fill);
      if (!m.counts) return tickerInto(p, m, left, y + (st.h - 56) / 2, 56, room, size + 3);
      countsLine(p, m, countsSize(p, m, 38, room), { x: left, top: y + st.top, line: st.aH });
      p.part("counts", x, y, w, st.top + st.aH);
      tickerInto(p, m, left, y + st.top + st.aH, m.tickerLook.large ? 50 : 40, room, size);
    },
  };
}

/** The counts alone, with "U.S. warnings" over them. */
function countsCell(pen: Pen, m: AirModel, st: StripStyle): Cell {
  const size = st.a === CALM.a ? 33 : 36;
  const labelled = !!m.counts!.label;
  return {
    part: "counts",
    w: st.side * 2 + 2 + Math.ceil(Math.max(countsLine(pen, m, size, undefined, { label: false }), pen.width(m.counts!.label, second(st)))),
    draw: (p, x, y) => {
      p.text(m.counts!.label, x + st.side, y + st.top, 36, second(st), AIR.soft);
      countsLine(p, m, size, { x: x + st.side, top: labelled ? y + st.top + 36 : y + (st.h - 46) / 2, line: 46 }, { label: false });
    },
  };
}

function messageCell(pen: Pen, m: AirModel, st: StripStyle): Cell {
  const max = 640;
  const s: Style = { size: 32, weight: 600, spacing: -0.3 };
  const lines = m.message!.length > 1 ? m.message! : pen.wrap(m.message![0]!, max, s);
  const top = pen.fit(lines[0]!, max, 32, 22, { weight: 600, spacing: -0.3 }).style;
  const under = lines[1] ? pen.fit(lines[1], max, st.b, 22, { weight: 520 }).style : null;
  const texts = [pen.cut(lines[0]!, max, top), under ? pen.cut(lines[1]!, max, under) : ""];
  return {
    part: "ticker",
    w: st.side * 2 + 2 + Math.ceil(Math.max(pen.width(texts[0]!, top), under ? pen.width(texts[1]!, under) : 0)),
    fill: m.tickerLook.fill ?? undefined,
    draw: (p, x, y) => {
      p.text(texts[0]!, x + st.side, under ? y + st.top : y + (st.h - st.aH) / 2, st.aH, top, m.tickerLook.ink);
      if (under) p.text(texts[1]!, x + st.side, y + st.top + st.aH, st.bH, under, m.tickerLook.soft);
    },
  };
}

function colourBar(p: Pen, colors: readonly string[], x: number, y: number, w: number, h: number) {
  p.rect(x - 2, y - 2, w + 4, h + 4, AIR.plate);
  // Each step reaches under the next, so no line of the background shows between two of them.
  colors.forEach((c, i) => p.rect(x + (w * i) / colors.length, y, (w * (colors.length - i)) / colors.length, h, c));
}

/** The radar's time, how old it is, and what its colours mean. Its width allows for every time the loop will show. */
function radarCell(pen: Pen, m: AirModel, st: StripStyle, barW?: number): Cell {
  const { label, age, labels, ages, key } = m.radar!;
  const em: Style = { size: st.em, weight: 560, spacing: -0.2 };
  const word: Style = { size: isTall(st) ? 31 : st.a === CALM.a ? 26 : 27, weight: 540 };
  const topW = widest(pen, [label, ...labels], first(st)) + (age ? 14 + widest(pen, [age, ...ages], em) : 0);
  const words = (key.low ? pen.width(key.low, word) + 12 : 0) + (key.high ? pen.width(key.high, word) + 12 : 0);
  const inner = Math.ceil(Math.max(topW, words + (barW ?? st.bar.w)));
  return {
    part: "radar",
    w: st.side * 2 + 2 + inner,
    draw: (p, x, y, w) => {
      const left = x + st.side;
      const base = y + st.top + st.aH / 2 + BASELINE * st.a;
      const end = p.text(label, left, y + st.top, st.aH, first(st), "#ffffff", { baseline: base });
      p.text(age, end + 14, y + st.top, st.aH, em, AIR.soft, { baseline: base });
      const top = y + st.top + st.aH;
      let l = left;
      if (key.low) l = p.text(key.low, l, top, st.bH, word, AIR.soft) + 12;
      const bar = barW ?? (isTall(st) ? w - st.side * 2 - words : st.bar.w);
      colourBar(p, key.colors, l, top + (st.bH - st.bar.h) / 2, bar, st.bar.h);
      if (key.high) p.text(key.high, l + bar + 12, top, st.bH, word, AIR.soft);
    },
  };
}

function clockCell(pen: Pen, m: AirModel, st: StripStyle): Cell {
  const { time, zone, date } = m.clock!;
  const em: Style = { size: st.em, weight: 560, spacing: -0.2 };
  return {
    part: "clock",
    w: st.side * 2 + 2 + Math.ceil(Math.max(pen.width(time, first(st)) + 14 + pen.width(zone, em), pen.width(date, second(st)))),
    draw: (p, x, y) => {
      const base = y + st.top + st.aH / 2 + BASELINE * st.a;
      const end = p.text(time, x + st.side, y + st.top, st.aH, first(st), "#ffffff", { baseline: base });
      p.text(zone, end + 14, y + st.top, st.aH, em, AIR.soft, { baseline: base });
      p.text(date, x + st.side, y + st.top + st.aH, st.bH, second(st), AIR.soft);
    },
  };
}

/** The strip's width when nothing in it grows. The station's plate has its own space at the picture's edge; any other first cell gets it here. */
const stripWidth = (cells: readonly Cell[], st: StripStyle, edge: number, lastPad: number) => cells.reduce((s, c) => s + c.w, 0) + (cells[0]?.part === "station" ? 0 : edge - st.side) + lastPad - st.side;

/** Lays the cells side by side: as wide as they are, or the picture's whole width with one of them taking the rest. */
function strip(pen: Pen, cells: Cell[], y: number, st: StripStyle, full: number | null, edge: number, lastPad: number): number {
  if (!cells.length) return 0;
  const extra = lastPad - st.side;
  const before = cells[0]!.part === "station" ? 0 : edge - st.side;
  const natural = stripWidth(cells, st, edge, lastPad);
  const w = full ?? natural;
  const spare = w - natural;
  const grower = cells.some((c) => c.grows) ? cells.findIndex((c) => c.grows) : Math.max(cells.findLastIndex((c) => c.part !== "station" && c !== cells.at(-1)), cells.length === 1 ? 0 : 1);
  pen.rect(0, y, w, st.h, AIR.navy);
  let x = 0;
  for (const [i, c] of cells.entries()) {
    const lead = i ? 0 : before;
    const cw = lead + c.w + (full != null && i === grower ? spare : 0) + (i === cells.length - 1 ? extra : 0);
    if (c.fill) pen.rect(x, y, cw, st.h, c.fill);
    if (i) pen.rect(x, y, 2, st.h, AIR.line);
    pen.part(c.part, x, y, cw, st.h);
    c.draw(pen, x + lead, y, cw - lead - (i === cells.length - 1 ? extra : 0));
    x += cw;
  }
  return w;
}

// ── A wide picture ──────────────────────────────────────────────────────────

const TAB = 64;
/** The sign over a forecast: on a phone 360 pixels wide its letters are still 14 pixels high. */
const LARGE_TAB = 104;
const signHeight = (m: AirModel) => (m.sign?.large ? LARGE_TAB : TAB);
const CARD_W = 436;

/** As wide as the signs "PICTURE HELD" and "PAUSED radar 5:35 PM" are. */
const SIGN_ROOM = 620;

/** The white sign: REPLAY and its date, PAUSED and the radar's time, FORECAST and when. */
function signTab(pen: Pen, m: AirModel, y: number, edge: boolean): number {
  const s = m.sign!;
  const size = s.large ? 76 : 42;
  const h = signHeight(m);
  const heavy: Style = { size, weight: 850, spacing: 0.2 };
  const plain: Style = { size, weight: 600, spacing: -0.6 };
  const w = MARGIN + pen.width(s.word, heavy) + (s.detail ? 18 + pen.width(s.detail, plain) : 0) + 34;
  if (edge) pen.rect(0, y - 5, w + 5, h + 10, AIR.sign);
  pen.rect(0, y, w, h, "#ffffff");
  const x = pen.text(s.word, MARGIN, y, h, heavy, AIR.sign);
  if (s.detail) pen.text(s.detail, x + 18, y, h, plain, AIR.sign);
  pen.part("sign", 0, y, w, h);
  return w;
}

function radarCard(pen: Pen, m: AirModel, right: number, bottom: number): Rect {
  const { label, age, labels, key } = m.radar!;
  const x = right - CARD_W;
  const inner = CARD_W - 34 - MARGIN;
  const title = pen.fit([label, ...labels].reduce((a, b) => (pen.width(b, { size: 40, weight: 720 }) > pen.width(a, { size: 40, weight: 720 }) ? b : a)), inner + 24, 40, 26, { weight: 720, spacing: -0.6 }).style;
  const words = key.low || key.high;
  const h = 18 + 46 + 36 + 12 + 22 + (words ? 36 : 0) + 16;
  const y = bottom - h - 2;
  pen.rect(x, y, CARD_W, h + 2, AIR.navy);
  pen.rect(x, bottom - 2, CARD_W, 2, AIR.line);
  const left = x + 34;
  pen.text(label, left, y + 18, 46, title, "#ffffff");
  pen.text(age, left, y + 64, 36, { size: 30, weight: 540 }, AIR.soft);
  colourBar(pen, key.colors, left, y + 112, inner, 22);
  if (words) {
    const s: Style = { size: 25, weight: 560 };
    const low = pen.width(key.low, s);
    const high = pen.width(key.high, s);
    const small = low + high + 20 > inner ? pen.fit(`${key.low}   ${key.high}`, inner, 25, 16, { weight: 560 }).style : s;
    pen.text(key.low, left, y + 140, 30, small, "#e4eaf4");
    pen.text(key.high, left + inner - pen.width(key.high, small), y + 140, 30, small, "#e4eaf4");
    if (key.mid) {
      const mw = pen.width(key.mid.text, s);
      const mx = left + inner * key.mid.at - mw / 2;
      if (mx > left + low + 14 && mx + mw < left + inner - high - 14) pen.text(key.mid.text, mx, y + 140, 30, s, "#e4eaf4");
    }
  }
  pen.part("radar", x, y, CARD_W, h + 2);
  return { x, y, w: CARD_W, h: h + 2 };
}

/** The person's own words, or the place, in their own colours. Flush with the edge like the warning's box, or a rounded box of its own. */
function ownBox(measure: Measure, own: NonNullable<AirModel["own"]>, W: number): { pen: Pen; x: number; w: number; h: number; gap: number } {
  const pen = new Pen(measure);
  const k = own.size;
  const x = own.square ? 0 : 72;
  const pad = own.square ? MARGIN : 44;
  const most = (own.compact ? 820 : W - 2 * 96) - pad - 44;
  const title = pen.fit(own.title, most, Math.round(66 * k), Math.round(38 * k), { weight: 800, em: -0.022 }).style;
  const line = pen.fit(own.line, most, Math.round(38 * k), Math.round(26 * k), { weight: 560, em: -0.006 }).style;
  const texts = [pen.cut(own.title, most, title), pen.cut(own.line, most, line)];
  const w = Math.ceil(pad + Math.max(pen.width(texts[0]!, title), pen.width(texts[1]!, line)) + 44);
  const titleH = title.size * 1.12;
  const lineH = line.size * 1.3;
  const h = Math.round(18 * k + titleH + (texts[1] ? lineH + 4 : 0) + 18 * k);
  const r = own.square ? 0 : 18;
  const halo = own.halo ? { halo: { color: own.halo, width: 6 * k } } : {};
  pen.rect(0, 0, w, h, own.fill, { alpha: own.opacity, r });
  if (own.square) pen.rect(0, 0, 16, h, own.bar);
  else pen.rect(16, 18, 10, h - 36, own.bar, { r: 5 });
  pen.text(texts[0]!, pad, 18 * k, titleH, title, own.ink, halo);
  pen.text(texts[1]!, pad, 18 * k + titleH + 4, lineH, line, own.ink, halo);
  pen.part("own", 0, 0, w, h);
  return { pen, x, w, h, gap: own.square ? 0 : 22 };
}

function wide(m: AirModel, W: number, H: number, measure: Measure, side: "bottom" | "top"): AirLayout {
  const pen = new Pen(measure);
  const plate = (st: StripStyle) => stationCell(pen, m, st, { pad: MARGIN, max: 470, wrapW: 400, live: m.live });
  const taken: Rect[] = [];

  // The strip along the bottom. The radar has a card of its own where the ticker needs the room.
  const compose = (st: StripStyle, card: boolean, place = !m.place?.across): Cell[] => [
    ...(m.station ? [plate(st)] : []),
    ...(m.place && place ? [placeCell(pen, m, st)] : []),
    ...(m.ticker ? [middleCell(pen, m, st)] : m.counts ? [countsCell(pen, m, st)] : []),
    ...(m.message ? [messageCell(pen, m, st)] : []),
    ...(card || !m.radar ? [] : [radarCell(pen, m, st)]),
    ...(m.clock ? [clockCell(pen, m, st)] : []),
  ];
  let card = !!m.ticker && !!m.radar;
  const calm = !m.lead && !m.ticker;
  let st = calm ? CALM : STRIP;
  if (m.ticker && m.tickerLook.large) st = { ...st, h: st.h + 10 };
  let cells = compose(st, card);
  if (!card && m.radar && stripWidth(cells, st, MARGIN, MARGIN) > W) {
    // A little closer together first.
    const tight = { ...st, side: 24 };
    const closer = compose(tight, false);
    card = stripWidth(closer, tight, MARGIN, MARGIN) > W;
    if (card) cells = compose(st, card);
    else [st, cells] = [tight, closer];
  }
  // Still too much, or more to say than the place's own: the place gets a box of its own over the strip.
  const lifted = !!m.place && (!!m.place.across || stripWidth(cells, st, MARGIN, MARGIN) > W);
  if (lifted) cells = compose(st, card, false);
  const over = stripWidth(cells, st, MARGIN, MARGIN) - W;
  if (over > 0) for (const c of cells) if (c.grows) c.w = Math.max(300, c.w - over);
  const free = calm ? 40 : 44;
  const full = card || !!m.ticker || stripWidth(cells, st, MARGIN, free) > W * 0.9;
  const stripY = H - st.h;
  const stripW = strip(pen, cells, stripY, st, full ? W : null, MARGIN, full ? MARGIN : free);
  taken.push({ x: 0, y: stripY, w: stripW, h: st.h });

  let cardBox: Rect | null = null;
  if (card) taken.push((cardBox = radarCard(pen, m, W, stripY)));

  // The warning's box, or the person's own.
  let boxTop = stripY;
  let boxW = 0;
  let hang = 0;
  /** Where the map's credit stands over a box as wide as the picture. */
  let creditFoot = stripY;
  const small: Style = { size: 21, weight: 540 };
  const room = W - widest(pen, pen.wrap(m.credit, 900, small, 3), small) - 48;
  if (m.lead) {
    const b = slab(measure, m.lead, card ? Math.min(BESIDE, W - CARD_W) : null, side === "top" ? 28 : 0);
    const y = side === "top" ? 0 : stripY - b.h;
    // The sign's place is kept while there's none, so the map doesn't move when it comes, and nothing lies there.
    const ty = side === "top" ? b.h : y - signHeight(m);
    const tw = m.sign ? signTab(pen, m, ty, !m.dark) : SIGN_ROOM;
    taken.push({ x: 0, y: ty, w: tw, h: signHeight(m) });
    if (side === "top") hang = b.h + TAB;
    else boxTop = y - TAB;
    creditFoot = tw > W / 2 ? ty : y;
    pen.group(`warning ${m.lead.id} ${side}`, () => pen.add(b.pen, 0, y));
    taken.push({ x: 0, y, w: b.w, h: b.h });
    boxW = b.w;
  } else {
    let y = stripY;
    if (lifted) {
      const b = placeBox(measure, m, cardBox ? cardBox.x : W);
      y -= b.h;
      pen.add(b.pen, 0, y);
      taken.push({ x: 0, y, w: b.w, h: b.h });
      boxW = b.w;
      if (b.w > room) creditFoot = y;
    }
    if (m.own) {
      const b = ownBox(measure, m.own, W);
      const at = side === "top" ? (b.gap ? 54 : 0) : y - b.gap - b.h;
      pen.add(b.pen, b.x, at);
      taken.push({ x: b.x, y: at, w: b.w, h: b.h });
      if (side === "top") hang = at + b.h;
      else {
        y = at - (b.gap ? 16 : 0);
        boxW = Math.max(boxW, b.x + b.w);
        if (creditFoot < stripY && b.x + b.w > room) creditFoot = at;
      }
    }
    if (m.sign) {
      y -= signHeight(m);
      const tw = signTab(pen, m, y, !m.dark);
      taken.push({ x: 0, y, w: tw, h: signHeight(m) });
    }
    boxTop = y;
  }

  // The map's credit, in the first corner on the right that nothing covers.
  const foot = cardBox ? cardBox.y : stripW > room ? stripY : H - 4;
  const top = m.lead ? (side === "bottom" && boxW > room ? creditFoot : foot) - 10 : Math.min(creditFoot, foot) - 10;
  credit(pen, m, { right: W - 24 }, top, 900, small);
  return { W, H, shapes: pen.shapes, parts: pen.parts, taken, free: { x: 72, y: hang + 56, w: W - 144, h: Math.max(0, boxTop - hang - 56 - 12) } };
}

/** On a light map dark letters with a light edge, on a dark one the other way round. */
function credit(pen: Pen, m: AirModel, at: { right: number } | { left: number }, bottom: number, max: number, s: Style): number {
  const lines = pen.wrap(m.credit, max, s, 3);
  const w = widest(pen, lines, s);
  const h = lines.length * 25;
  const left = "left" in at ? at.left : at.right - w;
  for (const [i, line] of lines.entries()) pen.text(line, "left" in at ? left : at.right - pen.width(line, s), bottom - h + i * 25, 25, s, m.dark ? "#c5cddb" : "#2c3646", { halo: { color: m.dark ? "#0b0f18" : "#ffffff", width: 5 } });
  pen.part("credit", left, bottom - h, w, h);
  return h;
}

// ── An upright picture ──────────────────────────────────────────────────────

const TALL_PAD = 56;
/** What the buttons and the caption of a short-video app may cover at the bottom of a 9:16 picture. An own estimate, on the generous side. */
export const COVERED_BELOW = 0.2;
/** What our estimate's tag needs under a warning: its height (marks.ts), and space around it. */
const TAG_ROOM = 184;

function tallBand(pen: Pen, m: AirModel, W: number, top: number): number {
  const h = top + 68;
  const s = m.sign;
  const ink = s ? AIR.sign : "#ffffff";
  const plain: Style = { size: 42, weight: 640, spacing: -0.6 };
  pen.rect(0, 0, W, h, s ? "#ffffff" : AIR.navy);
  const line = h - top;
  const clock = m.clock ? [m.clock.time, m.clock.zone].filter(Boolean).join(" ") : "";
  const right = clock ? W - TALL_PAD - pen.width(clock, plain) : W - TALL_PAD;
  let x = TALL_PAD;
  if (s) {
    x = pen.text(s.word, x, top, line, { size: 42, weight: 850, spacing: 0.2 }, ink) + 16;
    const { style } = pen.fit(s.detail, right - 24 - x, 42, 30, { weight: 640, spacing: -0.6 });
    // The date of a replay stays, whatever has to go for it.
    pen.text(s.detail, x, top, line, style, ink);
    if (clock && x + pen.width(s.detail, style) + 24 <= right) pen.text(clock, right, top, line, plain, ink);
  } else {
    if (m.live) {
      const ls: Style = { size: 34, weight: 850, spacing: 0.3 };
      const w = pen.width(m.live.word, ls) + 26;
      if (m.live.on) {
        pen.rect(x, top + (line - 46) / 2, w, 46, "#ffffff", { r: 5 });
        pen.text(m.live.word, x + 13, top + (line - 46) / 2, 46, ls, AIR.navy);
      }
      x += w + 16;
    }
    if (m.clock) pen.text(pen.cut(m.clock.date, right - 24 - x, plain), x, top, line, plain, ink);
    pen.text(clock, right, top, line, plain, ink);
  }
  pen.part("sign", 0, 0, W, h);
  return h;
}

function tallSlab(pen: Pen, lead: AirLead, y0: number, W: number): number {
  const c = lead.colors;
  const body = new Pen(pen.measure);
  const inner = W - 2 * TALL_PAD;
  let y = 20;
  source(body, lead, TALL_PAD, y, 36, 42, 34, inner);
  y += 45;
  const name = pen.fit(lead.name, inner, 128, 84, { weight: 820, em: -0.026 });
  const names = name.fits ? [lead.name] : pen.wrap(lead.name, inner, name.style);
  for (const l of names) {
    body.text(l, TALL_PAD, y, name.style.size * (names.length > 1 ? 0.98 : 1), name.style, c.ink);
    y += name.style.size * (names.length > 1 ? 0.98 : 1);
  }
  y += names.length > 1 ? 8 : 2;
  const { lines, style } = placesFit(pen, lead, inner, 58, 44, true);
  for (const l of lines) {
    body.text(l, TALL_PAD, y, style.size * 1.1, style, c.ink);
    y += style.size * 1.1;
  }
  if (lead.until) {
    const until = [lead.until.label, lead.until.time].filter(Boolean).join(" ");
    const both = `${until}${lead.left}`;
    const when = pen.fit(both, inner - (lead.left ? 72 : 0), 70, 40, { weight: 820, spacing: -2 }).style;
    y += 8;
    let x = body.text(until, TALL_PAD, y, 80, when, c.ink);
    if (lead.left) {
      body.rect(x + 34, y + 12, 4, 56, c.ink, { alpha: 0.5 });
      x = body.text(lead.left, x + 72, y, 80, when, c.ink);
    }
    y += 98;
  } else y += 20;
  pen.rect(0, y0, W, y, c.slab);
  pen.add(body, 0, y0);
  let bottom = y0 + y;
  if (lead.pct != null) {
    pen.rect(0, bottom, W, 10, c.spent);
    pen.rect(0, bottom, (W * lead.pct) / 100, 10, c.ink);
    bottom += 10;
  }
  if (lead.advice) {
    const { lead: bold, rest } = lead.advice;
    // As one text over two lines, the bold words first; three where even small letters need it.
    const styleOf = (size: number, isBold: boolean): Style => ({ size, weight: isBold ? 800 : 500, spacing: -0.3 });
    const words = [...bold.split(" ").map((w) => ({ w, b: true })), ...rest.split(" ").map((w) => ({ w, b: false }))];
    const flow = (size: number) => {
      const space = size * 0.25;
      const total = words.reduce((s, x) => s + pen.width(x.w, styleOf(size, x.b)) + space, -space);
      const rows: { items: typeof words; w: number }[] = [];
      // About equally long lines, never wider than the picture.
      const target = Math.min(inner, Math.max(total / Math.ceil(total / inner) + size * 1.6, inner * 0.5));
      let row: typeof words = [];
      let w = 0;
      for (const x of words) {
        const ww = pen.width(x.w, styleOf(size, x.b));
        if (row.length && w + space + ww > target) {
          rows.push({ items: row, w });
          row = [];
          w = 0;
        }
        w += (row.length ? space : 0) + ww;
        row.push(x);
      }
      rows.push({ items: row, w });
      return rows;
    };
    let size = 42;
    while (size > 34 && flow(size).length > 2) size--;
    const rows = flow(size);
    const lineH = size * 1.17;
    pen.rect(0, bottom, W, 13 + rows.length * lineH + 17, c.action);
    rows.forEach((r, i) => {
      let x = TALL_PAD;
      // Words of one weight are drawn together.
      for (let j = 0; j < r.items.length; ) {
        let k = j;
        while (k < r.items.length && r.items[k]!.b === r.items[j]!.b) k++;
        x = pen.text(r.items.slice(j, k).map((q) => q.w).join(" "), x, bottom + 13 + i * lineH, lineH, styleOf(size, r.items[j]!.b), c.ink) + size * 0.25;
        j = k;
      }
    });
    bottom += 13 + rows.length * lineH + 17;
  }
  pen.part("warning", 0, y0, W, bottom - y0);
  return bottom;
}

function tall(m: AirModel, W: number, H: number, measure: Measure, clear = 0): AirLayout {
  const pen = new Pen(measure);
  const start = Math.max(TOP_ROOM, clear);
  const inner = W - 2 * TALL_PAD;
  // Without a sign, LIVE or a clock there is nothing to say up there.
  let y = m.sign || m.live || m.clock ? tallBand(pen, m, W, start) : 0;
  const bare = y === 0;
  const { lead } = m;
  if (lead) {
    if (bare && clear) pen.rect(0, 0, W, (y = clear), AIR.navy);
    pen.group(`warning ${lead.id}`, () => (y = tallSlab(pen, lead, y, W)));
  } else if (m.own) {
    const b = ownBox(measure, { ...m.own, square: true, compact: false }, W);
    const max = Math.max(1, b.w / W);
    // The own box is as wide as the picture here; long words get smaller letters.
    const own = max > 1 ? ownBox(measure, { ...m.own, square: true, compact: false, size: m.own.size / max }, W) : b;
    if (bare) y = start;
    pen.rect(own.w, y, W - own.w, own.h, m.own.fill, { alpha: m.own.opacity });
    pen.add(own.pen, 0, y);
    y += own.h;
  }
  if (!m.lead && m.place) {
    const { title, status, across, alarm } = m.place;
    const top = y;
    const body = new Pen(measure);
    y += bare ? start : 16;
    if (title) {
      const name = pen.fit(title, inner, 92, 58, { weight: 800, em: -0.026 });
      const lines = name.fits ? [title] : pen.wrap(title, inner, name.style);
      for (const l of lines) {
        body.text(l, TALL_PAD, y, name.style.size * 1.05, name.style, "#ffffff");
        y += name.style.size * 1.05;
      }
      y += 6;
    }
    let size = 46;
    while (size > 32 && runLine(pen, status, { size, weight: 600 }, 760, size * 0.25, "", "") > inner) size--;
    runLine(body, status, { size, weight: 600 }, 760, size * 0.25, alarm ? "#ffffff" : AIR.soft, "#ffffff", { x: TALL_PAD, top: y, line: 55 });
    y += 55;
    if (across) {
      const s = { size: 40, weight: 600 };
      for (const r of wrapRuns(pen, across, s, 760, 10, inner)) {
        runLine(body, r, s, 760, 10, AIR.soft, "#ffffff", { x: TALL_PAD, top: y, line: 50 });
        y += 50;
      }
    }
    y += 24;
    pen.rect(0, top, W, y - top, AIR.navy);
    pen.add(body, 0, 0);
    pen.part("place", 0, top, W, y - top);
  }

  // The station, and the radar's time and colours, side by side; under each other when the names are long.
  const pair = (st: StripStyle) => {
    const plate = m.station ? stationCell(pen, m, st, { pad: TALL_PAD, max: 400, wrapW: 420, live: null }) : null;
    const radar = m.radar ? radarCell(pen, m, st) : null;
    return { st, plate, radar, fits: !plate || !radar || plate.w + radar.w + TALL_PAD - st.side <= W };
  };
  const close = [TALL, TALL_CLOSE].map(pair).find((p) => p.fits);
  const { st, plate, radar } = close ?? pair(TALL);
  if (!m.lead) {
    pen.rect(0, y, W, 2, AIR.line);
    y += 2;
  }
  if (bare && y <= 2) y = 0;
  const lift = y === 0 ? 44 : 0;
  if (lift) pen.rect(0, 0, W, lift, AIR.navy);
  y += lift;
  if (plate && radar && !close) {
    strip(pen, [{ ...plate, grows: true }], y, st, W, TALL_PAD, TALL_PAD);
    y += st.h;
    pen.rect(0, y, W, 2, AIR.line);
    y += 2;
    strip(pen, [{ ...radar, grows: true }], y, st, W, TALL_PAD, TALL_PAD);
  } else strip(pen, [...(plate ? [plate] : []), ...(radar ? [{ ...radar, grows: true }] : [])], y, st, W, TALL_PAD, TALL_PAD);
  if (plate || radar) y += st.h;

  if (m.counts || m.ticker || m.message) {
    const top = y;
    const body = new Pen(measure);
    y += 15;
    if (m.counts) {
      countsLine(body, m, countsSize(pen, m, 36, inner), { x: TALL_PAD, top: y, line: 46 });
      body.part("counts", 0, y, W, 46);
      y += 46;
    }
    if (m.ticker) {
      const h = m.tickerLook.large ? 52 : 44;
      if (m.tickerLook.fill) body.rect(0, y, W, h + 15, m.tickerLook.fill);
      tickerInto(body, m, TALL_PAD, y, h, inner, tickSize(m, 32));
      body.part("ticker", 0, y, W, h);
      y += h;
    } else if (m.message) {
      const s = pen.fit(m.message.join("  "), inner, 36, 24, { weight: 600, spacing: -0.3 }).style;
      body.text(pen.cut(m.message.join("  "), inner, s), TALL_PAD, y, 48, s, m.tickerLook.ink);
      body.part("ticker", 0, y, W, 48);
      y += 48;
    }
    y += 15;
    pen.rect(0, top, W, y - top, AIR.navy);
    pen.rect(0, top, W, 2, AIR.line);
    pen.add(body, 0, 0);
  }

  const small: Style = { size: 22, weight: 540 };
  const lines = pen.wrap(m.credit, W - 2 * TALL_PAD, small, 3).length;
  y += credit(pen, m, { left: TALL_PAD }, y + 14 + lines * 25, W - 2 * TALL_PAD, small);
  const below = H / W > 1.6 ? H * (1 - COVERED_BELOW) : H - 40;
  const room = Math.max(0, below - y - 37);
  // Beside an upright picture's warning there's no width for our estimate's tag: it goes below.
  const tag = lead ? Math.min(TAG_ROOM, Math.max(0, room - 400)) : 0;
  return { W, H, shapes: pen.shapes, parts: pen.parts, taken: [{ x: 0, y: 0, w: W, h: y + 19 }], free: { x: 44, y: y + 37, w: W - 88, h: room - tag } };
}

/** What of a picture has to be seen: not a surface that only fills up to an edge. How near to each edge it comes. */
function nearest({ W, H, shapes }: AirLayout): { left: number; right: number; bottom: number } {
  const near = { left: Infinity, right: Infinity, bottom: Infinity };
  const count = (x: number, y: number, w: number, h: number, surface = false) => {
    if (!surface || x > EDGE) near.left = Math.min(near.left, x);
    if (!surface || x + w < W - EDGE) near.right = Math.min(near.right, W - x - w);
    if (!surface || y + h < H - EDGE) near.bottom = Math.min(near.bottom, H - y - h);
  };
  for (const s of shapes) {
    if (s.t === "text") count(s.x, s.y - s.size, s.w, s.size * 1.2);
    else if (s.t === "rect") count(s.x, s.y, s.w, s.h, true);
    else count(s.x, s.y, s.t === "scroll" ? s.w : s.size, s.t === "scroll" ? s.h : s.size);
  }
  return near;
}
const EDGE = 0.5;

/**
 * The whole picture. `side`: where the warning's box is (map-layout's boxSide); an upright picture always has its words on
 * top. On a phone whose camera, round corners or bars reach into it (`inset`), everything that is
 * said moves in just so far that it's clear of them, and the surfaces under it still reach the edge. Without any the
 * picture is what it always was.
 */
export function layoutAir(m: AirModel, f: Pick<AirFormat, "W" | "H" | "tall" | "clear" | "inset">, measure: Measure, side: "bottom" | "top" = "bottom"): AirLayout {
  const { W, H, inset } = f;
  const lay = (w: number, h: number) => (f.tall ? tall(m, w, h, measure, f.clear) : wide(m, w, h, measure, side));
  const l = lay(W, H);
  if (!inset || !(inset.left || inset.right || inset.bottom)) return l;
  const near = nearest(l);
  const by = (k: "left" | "right" | "bottom") => (inset[k] ? Math.max(0, inset[k] - near[k]) : 0);
  const [dx, right, bottom] = [by("left"), by("right"), by("bottom")];
  if (!(dx || right || bottom)) return l;
  const inner = lay(W - dx - right, H - bottom);
  const box = <B extends Rect>(b: B): B => {
    const x = b.x <= EDGE ? 0 : b.x + dx;
    return { ...b, x, w: (b.x + b.w >= inner.W - EDGE ? W : b.x + b.w + dx) - x, h: b.y + b.h >= inner.H - EDGE ? H - b.y : b.h };
  };
  return {
    W,
    H,
    shapes: inner.shapes.map((s) => (s.t === "rect" ? box(s) : { ...s, x: s.x + dx })),
    parts: inner.parts.map((p) => ({ ...p, box: box(p.box) })),
    taken: inner.taken.map(box),
    free: { ...inner.free, x: inner.free.x + dx },
  };
}
