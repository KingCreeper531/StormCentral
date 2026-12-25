import { describe, expect, it } from "vitest";
import { HAZARD_COLORS } from "../../alerts";
import { UNITS } from "../../stormy/compiler/units";
import { CODE_READS, LAYER_COLORS, NO_DATA_RGBA, READS, readOf, READ_NAMES, stripeOver } from "./model";
import { hiddenAt, nameIn, soundsOfficial, textProblem, tidyCode } from "./text";
import { workedMs } from "@/lib/test-speed";

/** How far apart two colors look (CIEDE2000): 1 is barely seen, 10 is seen at a glance. */
function apart(p: string, q: string): number {
  const rad = Math.PI / 180;
  const lab = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    const [x, y, z] = [(r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, r * 0.2126 + g * 0.7152 + b * 0.0722, (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883].map((t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)) as [number, number, number];
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)] as const;
  };
  const [[l1, a1, b1], [l2, a2, b2]] = [lab(p), lab(q)];
  const mean = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const seven = (c: number) => Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7));
  const g = 1 + 0.5 * (1 - seven(mean));
  const [c1, c2] = [Math.hypot(g * a1, b1), Math.hypot(g * a2, b2)];
  const hue = (a: number, b: number) => (Math.atan2(b, a) / rad + 360) % 360;
  const [h1, h2] = [hue(g * a1, b1), hue(g * a2, b2)];
  const turn = ((h2 - h1 + 540) % 360) - 180;
  const dh = 2 * Math.sqrt(c1 * c2) * Math.sin((turn / 2) * rad);
  const [l, c, h] = [(l1 + l2) / 2, (c1 + c2) / 2, (h1 + turn / 2 + 360) % 360];
  const t = 1 - 0.17 * Math.cos((h - 30) * rad) + 0.24 * Math.cos(2 * h * rad) + 0.32 * Math.cos((3 * h + 6) * rad) - 0.2 * Math.cos((4 * h - 63) * rad);
  const [x, y, z] = [(l2 - l1) / (1 + (0.015 * (l - 50) ** 2) / Math.sqrt(20 + (l - 50) ** 2)), (c2 - c1) / (1 + 0.045 * c), dh / (1 + 0.015 * c * t)];
  return Math.sqrt(x * x + y * y + z * z - 2 * seven(c) * Math.sin(60 * rad * Math.exp(-(((h - 275) / 25) ** 2))) * y * z);
}

/** Drawn on the map as areas around storms, or over whole regions when storms are coming. */
const AROUND_STORMS = [
  "Tornado Warning",
  "Severe Thunderstorm Warning",
  "Flash Flood Warning",
  "Extreme Wind Warning",
  "Snow Squall Warning",
  "Special Marine Warning",
  "Dust Storm Warning",
  "Special Weather Statement",
  "Tornado Watch",
  "Severe Thunderstorm Watch",
  "Flash Flood Watch",
  "Flood Watch",
  "Flood Warning",
  "Flood Advisory",
  "Hurricane Warning",
];

describe("the colors of a layer", () => {
  const colors = Object.entries(LAYER_COLORS);

  it("measures colors as the standard does", () => {
    // Two pairs whose difference is known: the same color, and black on white.
    expect(apart("#336699", "#336699")).toBe(0);
    expect(apart("#000000", "#ffffff")).toBeCloseTo(100, 0);
    // The approved picture's orange next to the severe thunderstorm warning's: too close to tell apart.
    expect(apart("#ffb020", "#ffa500")).toBeLessThan(5);
  });
  it.each(AROUND_STORMS)("can't be taken for a %s", (event) => {
    const official = HAZARD_COLORS[event]!;
    expect(official).toMatch(/^#[0-9a-f]{6}$/);
    for (const [name, hex] of colors) expect([name, apart(hex, official) > 9]).toEqual([name, true]);
  });
  it("aren't any official color, to the letter", () => {
    const official = new Set(Object.values(HAZARD_COLORS).map((c) => c.toLowerCase()));
    for (const [, hex] of colors) expect(official.has(hex)).toBe(false);
  });
  it("can be told apart", () => {
    for (const [a, x] of colors) for (const [b, y] of colors) if (a !== b) expect([a, b, apart(x, y) > 9]).toEqual([a, b, true]);
  });
  it("leave the places without data see-through", () => {
    expect(NO_DATA_RGBA[3]).toBeLessThan(160);
  });
  it("have stripes that are seen, and can't be taken for a warning either", () => {
    for (const [name, hex] of colors) {
      const stripe = `#${stripeOver([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))).map((v) => v.toString(16).padStart(2, "0")).join("")}`;
      expect([name, apart(hex, stripe) > 15]).toEqual([name, true]);
      for (const event of AROUND_STORMS) expect([name, event, apart(stripe, HAZARD_COLORS[event]!) > 9]).toEqual([name, event, true]);
    }
  });
});

describe("what a layer reads", () => {
  it("has units that Stormy knows", () => {
    for (const { unit } of Object.values(CODE_READS)) expect(unit === "number" || UNITS.has(unit)).toBe(true);
    for (const n of READ_NAMES) for (const u of readOf(n).units ?? []) expect(UNITS.has(u)).toBe(true);
  });
  it("has one from the scan before for all that's about the storm", () => {
    expect(Object.keys(CODE_READS)).toEqual([...READ_NAMES.flatMap((n) => (n.startsWith("from_") ? [n] : [n, `${n}_before`]))]);
  });
  it("has sliders that make sense", () => {
    for (const n of READ_NAMES) {
      const [from, to, step] = READS[n].range;
      expect(from).toBeLessThan(to);
      expect((to - from) / step).toBeGreaterThan(20);
    }
  });
});

describe("text that may come from anyone", () => {
  it.each(["Danger spots", "Hail, 1.5 in+ (maybe)", "Granizo fuerte", "Viento > 60 mph", "What's growing?", "Días de tormenta", "Rotación ±2", "Watchtower", "Coastal storms", "Lluvia y viento"])("takes %j", (text) => {
    expect(textProblem(text)).toBeNull();
  });
  it.each([
    ["Tornado Warning", "official"],
    ["TORNADO  WARNING!", "official"],
    ["T0rnado Warn1ng", "official"],
    ["W A R N I N G", "official"],
    ["w.a.r.n.i.n.g", "official"],
    ["Severe thunderstorm watch", "official"],
    ["Flood advisory", "official"],
    ["Take cover now", "official"],
    ["Official NWS storm", "official"],
    ["Aviso de tornado", "official"],
    ["Alerta roja", "official"],
    ["Advertencia", "official"],
    ["Evacúe ahora", "official"],
    ["Emergency", "official"],
    ["x".repeat(41), "long"],
    // Cyrillic letters that look like ours, writing turned around, nothing at all between letters, a line break.
    ["Hаil", "letters"],
    ["abc\u202edef", "letters"],
    ["War\u200bning", "letters"],
    ["a\nb", "letters"],
    ["<b>", null],
    ["🌪", "letters"],
    ["ＷＡＲＮＩＮＧ", "letters"],
  ])("%j: %s", (text, problem) => {
    expect(textProblem(text)).toBe(problem);
  });
  it("reads accents however they're put together", () => {
    expect(tidyCode("a\u0301")).toBe("á");
    expect(soundsOfficial("evacu\u0301e")).toBe(true);
  });
  it("finds characters that can't be seen in code", () => {
    expect(hiddenAt('layer "x"\n  color pink where rain > 5 dBZ # ¿qué? 🌪\n')).toBe(-1);
    for (const c of ["\u202e", "\u2066", "\u200b", "\ufeff", "\u0000", "\u001b", "\u00ad", "\ud800", "\udf2a", "\ue001", "\u2028", "\u{e0041}", "\u{f0001}", "\u{10fffd}"]) expect(hiddenAt(`ab${c}`)).toBe(2);
  });
  it("keeps code in one form", () => {
    expect(tidyCode("a\r\nb \t \rc\n\n\n")).toBe("a\nb\nc\n");
  });
  it("finds a layer's name without reading the rest", () => {
    expect(nameIn('layer "Danger spots"\ncolor')).toBe("Danger spots");
    expect(nameIn('# hello\n\n  layer  " Hail "\nnonsense (((')).toBe("Hail");
    expect(nameIn("color pink where rain > 5 dBZ")).toBe("");
    expect(nameIn('layer "Tornado Warning"')).toBe("");
    expect(nameIn('layer "a\nb"')).toBe("");
  });
  it("finds a name fast in the worst text", () => {
    const t = workedMs();
    for (const s of [" ".repeat(100_000), "#".repeat(100_000), " \n".repeat(50_000), "# \n ".repeat(30_000), 'layer "' + "a".repeat(100_000)]) nameIn(s);
    expect(workedMs() - t).toBeLessThan(200);
  });
});
