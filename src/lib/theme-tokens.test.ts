import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { vividSkyGradient } from "@/components/background/sky";
import type { SkyPhase } from "./astro/sun";
import type { Scene } from "./weather/wmo";
import { FEATURED_THEMES } from "./addons/featured";
import { THEME_SLOTS, themeVars } from "./addons/manifest";
import { paletteOf } from "./theme";
import { FRAME_COLOR } from "./theme-boot";

/*
 * Reads the colours out of globals.css itself and works them out as the
 * browser does (variables, then color-mix in sRGB), for the built-in themes
 * and every theme add-on that ships with the app. A theme that gets hard to
 * read here is fixed in globals.css, in how the frame is worked out, not in
 * the theme's own file.
 */
const css = readFileSync(path.resolve(import.meta.dirname, "../app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

type Vars = Record<string, string>;
/** The declarations of every block with exactly this selector, outside any media query. */
function block(selector: string): Vars {
  const out: Vars = {};
  for (const m of css.matchAll(new RegExp(`^${selector.replace(/[[\]().*+?^$|\\]/g, "\\$&")} \\{([^}]*)\\}`, "gm")))
    for (const d of m[1]!.split(";")) {
      const at = d.indexOf(":");
      if (at > 0) out[d.slice(0, at).trim()] = d.slice(at + 1).trim();
    }
  return out;
}

const DARK = { ...block("@theme"), ...block("@theme static"), ...block(":root") };
const LIGHT = { ...DARK, ...block(':root[data-theme="light"]') };

type Rgb = [number, number, number];
const hex = (h: string): Rgb => {
  const s = h.length === 4 ? [...h.slice(1)].map((c) => c + c).join("") : h.slice(1, 7);
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)) as Rgb;
};

/** What the browser would paint for a value, given the variables in force. */
function color(value: string, vars: Vars): Rgb {
  const v = value.trim();
  if (/^#[0-9a-f]{3,8}$/i.test(v)) return hex(v);
  const ref = /^var\((--[\w-]+)\)$/.exec(v);
  if (ref) {
    const next = vars[ref[1]!];
    if (next === undefined) throw new Error(`${ref[1]} is not set`);
    return color(next, vars);
  }
  const mix = /^color-mix\(in srgb, (.+?) (\d+)%, (.+)\)$/.exec(v);
  if (!mix) throw new Error(`Can't work out "${v}"`);
  const [a, b, p] = [color(mix[1]!, vars), color(mix[3]!, vars), Number(mix[2]) / 100];
  return a.map((c, i) => c * p + b[i]! * (1 - p)) as Rgb;
}

const lum = (c: Rgb) => {
  const [r, g, b] = c.map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

const featured = (name: string) => FEATURED_THEMES.find((t) => t.name === name)!;

const PALETTES = {
  dark: block(':root[data-custom="dark"]'),
  light: block(':root:is([data-custom="light"], [data-custom="soft"])'),
  soft: { ...block(':root:is([data-custom="light"], [data-custom="soft"])'), ...block(':root[data-custom="soft"]') },
};

/** The variables on <html> with a theme add-on in use: its own win over everything, and `data-custom` adds the worked-out ones. */
function withAddon(base: "dark" | "light", colors: Vars): Vars {
  const own = Object.fromEntries(Object.entries(colors).filter(([k]) => k.startsWith("--color-")));
  return { ...(base === "light" ? LIGHT : DARK), ...(Object.keys(own).length > 0 && { ...block(":root[data-custom]"), ...PALETTES[paletteOf(own["--color-surface-1"], own["--color-ink"], base)] }), ...own };
}

const THEMES: [string, Vars][] = [["built-in dark", DARK], ["built-in light", LIGHT]];
for (const theme of FEATURED_THEMES) {
  // A theme that follows the sun is shown both ways.
  for (const base of theme.followSun ? (["dark", "light"] as const) : [theme.base]) THEMES.push([`${theme.name}, ${base}`, withAddon(base, themeVars(theme))]);
  // Somebody's add-on may follow the sun with one palette for day and night: every slot set, over the other built-in theme.
  if (theme.followSun) continue;
  const whole = themeVars({ colors: Object.fromEntries(THEME_SLOTS.map((s) => [s, theme.colors[s] ?? (theme.base === "light" ? LIGHT : DARK)[`--color-${s}`]!])) });
  THEMES.push([`${theme.name}'s colours in the ${theme.base === "light" ? "night" : "day"}`, withAddon(theme.base === "light" ? "dark" : "light", whole)]);
}
// Well-known light palettes with a paler text colour than any theme that ships: 4.5:1 on their own pages, as the guide asks.
for (const [name, colors] of [
  ["Catppuccin Latte", { "surface-1": "#eff1f5", "surface-2": "#e6e9ef", "surface-3": "#dce0e8", ink: "#4c4f69", "ink-2": "#5c5f77" }],
  ["Rose Pine Dawn", { "surface-1": "#fffaf3", "surface-2": "#faf4ed", "surface-3": "#f2e9e1", ink: "#575279", "ink-2": "#625d85" }],
  ["Solarized Light as published", { "surface-1": "#fdf6e3", "surface-2": "#f7f0dc", "surface-3": "#eee8d5", ink: "#586e75", "ink-2": "#586e75" }],
] as const)
  THEMES.push([name, withAddon("light", themeVars({ colors }))]);

/** Text, then what it stands on. */
const TEXT: [string, string][] = [
  ["frame-ink", "frame"],
  ["frame-ink", "frame-2"],
  ["frame-ink-2", "frame"],
  ["frame-ink-2", "frame-2"],
  ["est", "frame"],
  ["est", "frame-2"],
  ["warn-ink", "warn"],
  ["warn-ink", "warn-2"],
  ["warn-ink", "urgent"],
  ["warn-ink", "urgent-2"],
  ["sky-ink", "sky"],
  ["sky-ink-2", "sky"],
];
/** Icons, underlines and marks. */
const MARKS: [string, string][] = [
  ["frame-mark", "frame"],
  ["frame-mark", "frame-2"],
];
const STATUS = ["go", "caution", "nogo"];
const SURFACES = ["surface-1", "surface-2", "surface-3"];

describe.each(THEMES)("%s", (_name, vars) => {
  const get = (token: string, v = vars) => color(`var(--color-${token})`, v);

  it.each(TEXT)("%s on %s reads as text", (ink, ground) => {
    expect(contrast(get(ink), get(ground))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(MARKS)("%s on %s reads as a mark", (mark, ground) => {
    expect(contrast(get(mark), get(ground))).toBeGreaterThanOrEqual(3);
  });

  it("red reads as text on the page's panels: Storm history names tornado warnings in it", () => {
    expect(contrast(get("nogo"), get("surface-1"))).toBeGreaterThanOrEqual(4.5);
  });

  // Inside `on-frame`, `on-frame-2` and `on-sky` the ordinary tokens point at the frame's colours.
  it.each(["on-frame", "on-frame-2", "on-sky"])("%s: text and status colours read on each of its surfaces", (utility) => {
    const own = block(`@utility ${utility}`);
    expect(own["--color-ink"]).toBeDefined();
    const inside = { ...vars, ...own };
    // The utility's own declarations refer to the outer tokens, never to each other.
    const at = (token: string) => (own[`--color-${token}`] ? color(own[`--color-${token}`]!, vars) : get(token, inside));
    for (const surface of SURFACES) {
      for (const ink of ["ink", "ink-2", "ink-3"]) expect(contrast(at(ink), at(surface)), `${ink} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(at("accent"), at(surface)), `accent on ${surface}`).toBeGreaterThanOrEqual(3);
      for (const s of STATUS) expect(contrast(at(s), at(surface)), `${s} on ${surface}`).toBeGreaterThanOrEqual(3);
    }
  });

  // Radar's bar and cards have a few colours of their own.
  it.each([
    ["--bar-scan", "--color-frame", 3],
    ["--color-frame-ink", "--map-card", 4.5],
    ["--color-frame-ink-2", "--map-card", 4.5],
    ["--color-frame-ink", "--map-card-on", 4.5],
  ])("%s on %s reads", (mark, ground, least) => {
    expect(contrast(color(`var(${mark})`, vars), color(`var(${ground})`, vars))).toBeGreaterThanOrEqual(least);
  });

  it("keeps the act-now red and orange", () => {
    for (const t of ["warn", "warn-2", "warn-ink", "urgent", "urgent-2"]) expect(vars[`--color-${t}`]).toBe(DARK[`--color-${t}`]);
  });
});

describe("the frame's colours", () => {
  it("are the same before the page runs (browser bar) as in the stylesheet", () => {
    expect(FRAME_COLOR.dark).toBe(DARK["--color-frame"]);
    expect(FRAME_COLOR.light).toBe(LIGHT["--color-frame"]);
  });

  it("follow a theme add-on that sets colours, and stay navy for one that sets none", () => {
    const frame = (name: string) => color("var(--color-frame)", THEMES.find(([n]) => n.startsWith(name))![1]);
    expect(frame("Dracula")).toEqual(hex(featured("Dracula").colors["surface-1"]!));
    expect(frame("Paper")).toEqual(hex(featured("Paper").colors.ink!));
    expect(frame("Sky, light")).toEqual(hex(FRAME_COLOR.light));
  });
});

describe("the live sky of the Sky theme", () => {
  const SCENES: Scene[] = ["clear", "partly", "cloudy", "fog", "drizzle", "rain", "freezing", "snow", "hail", "storm"];
  /** The theme follows the sun: light until the end of civil twilight. */
  const PHASES: [SkyPhase, Vars][] = [["day", LIGHT], ["golden", LIGHT], ["civil", LIGHT], ["nautical", DARK], ["astronomical", DARK], ["night", DARK]];
  /** A rule's background, as the share of a token that covers the sky. */
  const veil = (selector: string) => {
    const m = /^color-mix\(in srgb, var\(--color-([\w-]+)\) (\d+)%, transparent\)$/.exec(block(selector)["background"] ?? block(selector)["background-color"] ?? "");
    if (!m) throw new Error(`${selector} has no see-through background`);
    return { token: m[1]!, share: Number(m[2]) / 100 };
  };

  it.each([
    ['the quiet-day column', ':root[data-sky="vivid"] .on-sky:not([data-chrome])', ["sky-ink", "sky-ink-2"]],
    ["a page's title", ':root[data-sky="vivid"] .page-head', ["ink", "ink-2"]],
  ] as const)("%s lets the sky through and its text still reads, whatever the weather and the hour", (_name, selector, inks) => {
    const { token, share } = veil(selector);
    expect(share).toBeLessThanOrEqual(0.85);
    for (const scene of SCENES)
      for (const [phase, vars] of PHASES)
        // Storm clouds are dark bands across a grey day (live-sky.tsx): about this colour at their middle.
        for (const [stop] of `${vividSkyGradient(scene, phase)}${scene === "storm" || scene === "hail" ? " #404857" : ""}`.matchAll(/#[0-9a-f]{6}/g)) {
          const cover = color(`var(--color-${token})`, vars);
          const ground = cover.map((c, i) => c * share + hex(stop)[i]! * (1 - share)) as Rgb;
          for (const ink of inks) expect(contrast(color(`var(--color-${ink})`, vars), ground), `${ink}, ${scene}, ${phase}, ${stop}`).toBeGreaterThanOrEqual(4.5);
        }
  });
});
