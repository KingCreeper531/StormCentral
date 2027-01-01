import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BUILT_IN, colorReader, PARTS, type Note } from "./look";
import { parseAddon, themeLook, type ThemeAddon } from "./manifest";
import { makeThemeApi, readTheme, themeFile } from "./theme-api";

const FILE = "https://raw.githubusercontent.com/someone/aero/HEAD/stormcentral.json";
const theme = (m: Record<string, unknown>, notes?: Note[]) => parseAddon({ type: "theme", name: "T", ...m }, { id: FILE, homepage: null }, notes) as ThemeAddon;
const AERO = {
  base: "auto",
  palette: { aqua: "#1fb6ff", deep: "darken($aqua, 45%)", leaf: "#7ed321" },
  colors: { canvas: "#d9f2ff", "surface-1": "#ffffff", "surface-2": "mix($aqua, #ffffff, 88%)", ink: "#0b3350", "ink-2": "#274a63", "ink-3": "#3c5c73", accent: "$deep", line: "#a9d8f0" },
  page: {
    fill: [
      { type: "radial", at: [18, 24], radius: 90, stops: ["alpha(#ffffff, 70%)", ["alpha(#ffffff, 15%)", 70], ["alpha(#ffffff, 0%)", 100]] },
      { type: "linear", angle: 180, stops: ["#5cc8ff", ["#dff6ff", "55%"], "lighten($leaf, 30%)"] },
    ],
    image: "sky.webp",
  },
  parts: {
    panel: { fill: "alpha(#ffffff, 84%)", border: "#ffffff", shadow: [{ y: 8, blur: 24, color: "alpha($deep, 30%)" }, { inset: true, y: 1, color: "#ffffff" }] },
    bar: { gloss: 0.25, blur: 12 },
    button: { fill: { stops: ["#f4fcff", "#bfe9ff"] }, gloss: 0.8, border: "$aqua" },
    primary: { fill: { stops: ["#1276b8", "#0a4f80"] }, text: "#ffffff" },
  },
  night: { colors: { canvas: "#04121f", "surface-1": "#0a2236", "surface-2": "#103049", ink: "#eaf7ff", "ink-2": "#a9c9dd", "ink-3": "#86a9bf", accent: "$aqua" }, page: { fill: { stops: ["#03101c", "#0a3a5a"] } }, parts: { panel: { fill: "alpha(#0a2236, 88%)" }, button: { fill: "#123a57" }, primary: { fill: "$aqua" } } },
  font: "humanist",
  corners: { panel: 16, control: 10 },
};

describe("a theme's colours", () => {
  const read = colorReader({ aqua: "#1fb6ff", sea: "mix($aqua, #000000, 50%)", a: "$b", b: "$a", __proto__: "#111111" });
  it("are names and sums of its own, and hex in the end", () => {
    expect([read("$aqua"), read("$sea"), read("lighten(#000000, 50%)"), read("darken(#ffffff, 20%)"), read("alpha($aqua, 50%)"), read("mix(#f00, mix(#0f0, #00f, 50%), 0%)")]).toEqual(["#1fb6ff", "#105b80", "#808080", "#cccccc", "#1fb6ff80", "#ff0000"]);
  });
  it("are nothing else", () => {
    for (const bad of ["red", "$gone", "$a", "$constructor", "url(https://x.example/a.png)", "mix(#fff, #000)", "alpha(#fff, 50%); color: red", "var(--color-warn)", "lighten(#fff, -5%)", "", 7, null, "mix(".repeat(200)]) expect(read(bad), String(bad)).toBeNull();
  });
  it("come to an end, however often names use names", () => {
    const names = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`n${i}`, `mix($n${i + 1}, mix($n${i + 1}, $n${i + 1}, 50%), 50%)`]));
    expect(colorReader({ ...names, n11: "#abcdef" })("$n0")).toBeNull();
    expect(colorReader({ ...names, n5: "#abcdef" })("$n0")).toBe("#abcdef");
  });
});

describe("a theme's looks", () => {
  it("are kept as they are when they're read again from the device", () => {
    const notes: Note[] = [];
    const t = theme(AERO, notes);
    expect(notes).toEqual([]);
    expect(Object.keys(t.parts!)).toEqual(["panel", "bar", "button", "primary"]);
    expect(t.page!.image).toBe("https://raw.githubusercontent.com/someone/aero/HEAD/sky.webp");
    const again = parseAddon(JSON.parse(JSON.stringify(t)), { id: t.id, homepage: null });
    expect(again).toEqual(t);
    // And from the file the editor makes of them.
    expect(theme(themeFile(t))).toEqual(t);
  });

  it("have a night of their own", () => {
    const t = theme(AERO);
    const [day, night] = [themeLook(t, "light"), themeLook(t, "dark")];
    expect(day.vars["--color-canvas"]).toBe("#d9f2ff");
    expect(night.vars["--color-canvas"]).toBe("#04121f");
    expect(night.vars["--color-line"]).toBe("#a9d8f0");
    expect(night.vars["--t-page"]).toMatch(/^linear-gradient\(180deg, #03101c 0%, #0a3a5a 100%\), url\("https:\/\/raw\.githubusercontent\.com\/someone\/aero\/HEAD\/sky\.webp"\)/);
    expect(day.parts).toBe("page panel bar button primary corners");
    expect(night.vars["--t-primary-text"]).toBe("#04121f");
    // Polished, the bar would swallow its quieter words: they get the colour of the others.
    expect([day.vars["--t-bar-quiet"], themeLook(theme({ ...AERO, parts: { bar: { gloss: 0.05 } } }), "light").vars["--t-bar-quiet"]]).toEqual(["#ffffff", "#bbc6ce"]);
  });

  it("never have words that can't be read", () => {
    const notes: Note[] = [];
    const t = theme({ base: "light", parts: { panel: { fill: "alpha(#ffffff, 20%)" }, field: { fill: { stops: ["#ffffff", "#333333"] } }, button: { fill: "#777777", text: "#888888" }, primary: { fill: { stops: ["#ffffff", "#000000"] } }, bar: { fill: "#ffffff" }, overlay: { fill: "#ffffff" } } }, notes);
    expect(Object.keys(t.parts!)).toEqual(["overlay"]);
    expect(notes.map((n) => n.vars!.part)).toEqual(["panel", "bar", "button", "primary", "field"]);
    // Gloss counts: white words on a middle blue are fine until it's polished.
    expect(theme({ base: "light", parts: { primary: { fill: "#0b66b0", text: "#ffffff" } } }).parts).toHaveProperty("primary");
    expect(theme({ base: "light", colors: { ink: "#111111" }, parts: { primary: { fill: "#0b66b0", text: "#ffffff", gloss: 0.5 } } })).not.toHaveProperty("parts");
  });

  it("say what was left out of them", () => {
    const notes: Note[] = [];
    theme({ base: "light", colors: { ink: "navy", glass: "#ffffff" }, parts: { warning: { fill: "#00ff00" }, overlay: { border: "red", fill: ["#ffffff", { stops: ["#fff"] }], shadow: {} } }, page: { image: "https://pictures.example/a.png" }, night: {} }, notes);
    expect(notes.map((n) => n.vars?.what ?? n.vars?.value ?? n.text.slice(0, 20))).toEqual(["ink", "glass", "The page's picture w", "warning", "overlay", "overlay.border", "overlay", '"night" is used only']);
  });

  it("put nothing of a theme's own words into the stylesheet", () => {
    const bad = '#fff;} body{display:none} url("https://evil.example/x")';
    const t = theme({
      base: "light",
      colors: { ink: "#111111", accent: bad },
      page: { fill: [bad, { type: bad, angle: bad, at: [bad, bad], radius: bad, stops: [["#ffffff", bad], "#eeeeee"] }, { type: "radial", at: [bad, 5], stops: ["#ffffff", "#eeeeee"] }], image: 'a.png") , url("https://evil.example/x.png' },
      parts: { overlay: { fill: "#ffffff", border: bad, blur: bad, gloss: bad, shadow: { x: bad, blur: 1e9, color: "#000000" } }, [bad]: { fill: "#ffffff" } },
      corners: { panel: bad, control: 1e9 },
    });
    const { vars, parts } = themeLook(t, "light");
    expect(JSON.stringify([vars, parts])).not.toMatch(/evil|[;{]\s*(?:body|display)|\}\s*body/);
    for (const [name, value] of Object.entries(vars)) {
      expect(name).toMatch(/^--(?:color|t|overlay)-[a-z0-9-]+$/);
      expect(value, name).toMatch(/^[\w#%.,() -]+$/);
    }
    for (const part of parts.split(" ")) expect([...PARTS, "page", "corners"]).toContain(part);
  });

  it("take a picture from GitHub only", () => {
    const image = (v: unknown, id = FILE) => (parseAddon({ type: "theme", name: "T", colors: { ink: "#111111" }, page: { image: v } }, { id, homepage: null }) as ThemeAddon).page?.image;
    expect(image("art/sky.png")).toBe("https://raw.githubusercontent.com/someone/aero/HEAD/art/sky.png");
    expect(image("https://raw.githubusercontent.com/a/b/main/c.jpg?token=1")).toBe("https://raw.githubusercontent.com/a/b/main/c.jpg");
    for (const no of ["http://raw.githubusercontent.com/a/b/c.png", "https://raw.githubusercontent.com.evil.example/a.png", "//evil.example/a.png", "data:image/png;base64,AA", "sky.svg", 3]) expect(image(no), String(no)).toBeUndefined();
    expect(image("sky.png", "own:t")).toBeUndefined();
  });

  it("know the built-in colours they stand on", () => {
    const css = readFileSync(path.resolve(import.meta.dirname, "../../app/globals.css"), "utf8");
    const blocks = { dark: css.slice(css.indexOf("@theme static"), css.indexOf(':root[data-theme="light"] {')) , light: css.slice(css.indexOf(':root[data-theme="light"] {')) };
    const first = css.slice(css.indexOf("@theme {"));
    for (const [name, slots] of Object.entries(BUILT_IN)) for (const [slot, color] of Object.entries(slots)) expect((name === "dark" ? first : blocks.light).match(new RegExp(`--color-${slot}: (#[0-9a-f]{6});`))?.[1], `${name} ${slot}`).toBe(color);
  });
});

it("the guide's example and the editor's work as written", () => {
  const guide = readFileSync(path.resolve(import.meta.dirname, "../../../examples/addons/README.md"), "utf8");
  const files = [...guide.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]!) as Record<string, unknown>).filter((m) => m.type === "theme");
  const lab = readFileSync(path.resolve(import.meta.dirname, "../../components/settings/theme-lab.tsx"), "utf8");
  files.push(JSON.parse(/const STARTER = `([\s\S]*?)`;/.exec(lab)![1]!) as Record<string, unknown>);
  expect(files).toHaveLength(3);
  for (const f of files) {
    const notes: Note[] = [];
    const t = readTheme(f, notes);
    expect(notes, t.name).toEqual([]);
    expect(Object.keys(t.parts ?? {}).length + Object.keys(t.night?.parts ?? {}).length, t.name).toBe(Object.keys((f.parts as object) ?? {}).length * (t.night ? 2 : 1));
  }
});

describe("window.stormcentral.theme", () => {
  const make = () => {
    const listeners = new Set<() => void>();
    const s = { trial: null as ThemeAddon | null, themes: [] as ThemeAddon[], activeTheme: null as string | null, setTrial: (t: ThemeAddon | null) => ((s.trial = t), listeners.forEach((l) => l())), install: (t: ThemeAddon) => ((s.themes = [t]), (s.activeTheme = t.id), (s.trial = null), listeners.forEach((l) => l())) };
    (globalThis as { document?: unknown }).document ??= { documentElement: { dataset: { theme: "light" } } };
    return { s, api: makeThemeApi({ getState: () => s as never, subscribe: (l: never) => (listeners.add(l), () => listeners.delete(l)) } as never) };
  };
  it("tries, recolours, keeps and lets go", () => {
    const { s, api } = make();
    const heard: unknown[] = [];
    const off = api.on((t) => heard.push(t?.name ?? null));
    expect(api.check(AERO)).toEqual({ ok: true, notes: [expect.stringContaining("picture was left out")] });
    expect(s.trial).toBeNull();
    expect(api.try({ ...AERO, name: "Aero", page: undefined }).ok).toBe(true);
    expect(api.colors({ accent: "darken($mine, 50%)" }, { mine: "#ff8800" })).toEqual({ ok: true, notes: [] });
    expect([s.trial!.colors.accent, s.trial!.night!.colors.accent, s.trial!.colors.ink]).toEqual(["#804400", "#804400", "#0b3350"]);
    expect(api.keep()).toEqual({ ok: true, notes: [] });
    expect([s.activeTheme, s.trial]).toEqual(["own:aero", null]);
    api.reset();
    expect(api.keep().ok).toBe(false);
    off();
    expect(heard).toEqual(["Aero", "Aero"]);
  });
  it("says what is wrong instead of throwing", () => {
    const { s, api } = make();
    for (const bad of ["{", 5, null, [], { type: "plugin", layers: [{ type: "geojson", url: "https://a.example/b.json" }] }, { colors: {} }]) {
      const r = api.try(bad);
      expect([r.ok, r.notes.length], JSON.stringify(bad)).toEqual([false, 1]);
    }
    expect(s.trial).toBeNull();
    expect(() => readTheme("{")).toThrow(/valid JSON/);
  });
});
