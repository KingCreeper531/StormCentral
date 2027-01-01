import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LOCATION } from "@/store/app-store";
import { sunTheme } from "./sun-theme";
import { computedToHex, paletteOf } from "./theme";
import { TEXT_SIZE_KEY, TEXT_SIZES } from "./text-size";
import { FRAME_COLOR, THEME_BOOT_SCRIPT } from "./theme-boot";

/** Runs the pre-paint boot script against a stand-in document and storage; returns <html>'s state. */
function boot(stored: Record<string, unknown>, search = "") {
  const props: Record<string, string> = {};
  const root = { dataset: {} as Record<string, string>, style: { colorScheme: "", setProperty: (k: string, v: string) => (props[k] = v) } };
  const meta = { content: "", setAttribute: (_: string, v: string) => (meta.content = v) };
  const storage = { getItem: (k: string) => (k in stored ? JSON.stringify(stored[k]) : null) };
  const media = () => ({ matches: false });
  new Function("localStorage", "window", "matchMedia", "document", THEME_BOOT_SCRIPT)(storage, { matchMedia: media, location: { search } }, media, { documentElement: root, querySelectorAll: () => [meta] });
  return { dataset: root.dataset, props, bar: meta.content };
}

const withTheme = (theme: Record<string, unknown>) => ({
  "stormcentral:addons:v1": { state: { activeTheme: "t", themes: [{ id: "t", ...theme }] } },
});

describe("THEME_BOOT_SCRIPT", () => {
  it("puts the letters' size on <html> before the page paints, also when nothing else is saved", () => {
    const root = { dataset: {} as Record<string, string>, style: { setProperty() {} } };
    new Function("localStorage", "window", "document", THEME_BOOT_SCRIPT)({ getItem: (k: string) => (k === TEXT_SIZE_KEY ? "larger" : null) }, {}, { documentElement: root, querySelectorAll: () => [] });
    expect(root.dataset).toEqual({ text: "larger", theme: "dark" });
    // The page's own style has every size that can be chosen.
    const css = readFileSync(path.resolve(import.meta.dirname, "../app/globals.css"), "utf8");
    for (const size of TEXT_SIZES) if (size !== "normal") expect(css).toContain(`html[data-text="${size}"]`);
  });

  it("puts a theme's night and its gradients on <html> before the page paints", () => {
    const night = { colors: { "surface-1": "#0a2236", ink: "#eaf7ff" } };
    const look = { t: { light: { parts: "page", vars: { "--t-page": "linear-gradient(#ffffff, #eeeeee)" } }, dark: { parts: "page bar", vars: { "--t-page": "linear-gradient(#000000, #111111)", "--color-warn": "#00ff00", "--t-x:y": "1" } } } };
    const at = (ms: number, looks: unknown = look) => {
      vi.spyOn(Date, "now").mockReturnValue(ms);
      const r = boot({ ...withTheme({ followSun: true, colors: { "surface-1": "#ffffff", ink: "#0b3350" }, night, font: "humanist" }), "stormcentral:look:v1": looks });
      vi.restoreAllMocks();
      return r;
    };
    const [noon, midnight] = [Date.UTC(2026, 5, 21, 18), Date.UTC(2026, 5, 21, 6)];
    expect(at(noon)).toMatchObject({ dataset: { theme: "light", parts: "page", font: "humanist", custom: "light" }, props: { "--color-ink": "#0b3350", "--t-page": "linear-gradient(#ffffff, #eeeeee)" } });
    expect(at(midnight)).toMatchObject({ dataset: { theme: "dark", parts: "page bar", custom: "dark" }, props: { "--color-ink": "#eaf7ff", "--t-page": "linear-gradient(#000000, #111111)" }, bar: "#0a2236" });
    // Only looks come from there, and a broken one costs nothing else.
    expect(Object.keys(at(midnight).props).filter((n) => /warn|x:y/.test(n))).toEqual([]);
    expect(at(midnight, { t: { dark: { vars: 5 } } }).dataset).toMatchObject({ theme: "dark" });
    expect(at(noon, { t: null }).dataset).toMatchObject({ theme: "light" });
  });

  it("puts a dot-matrix theme's font, icons and corners on <html> before the page paints", () => {
    const { dataset, props } = boot(withTheme({ base: "dark", font: "dot", icons: "dot", corners: "pill", colors: { canvas: "#000000", accent: "#ff3b3f" } }));
    expect(dataset).toMatchObject({ theme: "dark", font: "dot", icons: "dot", corners: "pill" });
    expect(props["--color-accent"]).toBe("#ff3b3f");
  });

  it("leaves the font alone for other themes, and for no theme", () => {
    expect(boot(withTheme({ base: "light", colors: { canvas: "#ffffff" } })).dataset).toEqual({ theme: "light", custom: "light" });
    expect(boot({}).dataset).toEqual({ theme: "dark" });
  });

  it("marks a theme that sets colours, so its frame is right from the first paint, and not one that sets none", () => {
    expect(boot(withTheme({ base: "dark", colors: { "surface-1": "#282a36" } })).dataset.custom).toBe("dark");
    expect(boot(withTheme({ base: "light", colors: {}, sky: "vivid" })).dataset).not.toHaveProperty("custom");
    expect(boot(withTheme({ base: "light", colors: { ink: "red" } })).dataset).not.toHaveProperty("custom");
  });

  it("agrees with the app on whether a theme's own colours are dark or light, in every way to write them", () => {
    const COLORS = [undefined, "#282a36", "#f8f8f2", "#fff", "#fffc", "#222", "#4c4f69", "#eff1f5ff", "#073642"];
    for (const base of ["dark", "light"] as const)
      for (const surface of COLORS)
        for (const ink of COLORS)
          expect(boot(withTheme({ base, colors: { accent: "#ff0000", ...(surface && { "surface-1": surface }), ...(ink && { ink }) } })).dataset.custom, `${base} ${surface} ${ink}`).toBe(paletteOf(surface, ink, base));
  });

  describe("a theme that follows the sun", () => {
    afterEach(() => vi.useRealTimers());
    const sky = withTheme({ base: "dark", followSun: true, sky: "vivid", colors: {} });
    const at = (lat: number, lon: number) => ({ ...sky, "stormcentral:v1": { state: { location: { lat, lon } } } });
    const bootAt = (iso: string, stored: Record<string, unknown>, search?: string) => {
      vi.useFakeTimers({ now: new Date(iso) });
      return boot(stored, search).dataset.theme;
    };

    it("opens light while the sun is up at the saved place, also after 7 PM", () => {
      expect(bootAt("2023-04-19T19:35:00-05:00", at(35.22, -97.44))).toBe("light");
      expect(bootAt("2023-04-19T21:00:00-05:00", at(35.22, -97.44))).toBe("dark");
      expect(bootAt("2023-12-21T18:30:00-06:00", at(35.22, -97.44))).toBe("dark");
      // Midnight sun, and the other side of the world.
      expect(bootAt("2023-06-21T23:30:00+02:00", at(69.65, 18.96))).toBe("light");
      expect(bootAt("2023-04-19T19:35:00-05:00", at(-33.87, 151.21))).toBe("light");
    });

    it("knows a theme file's own word for it", () => {
      expect(bootAt("2023-04-19T19:35:00-05:00", withTheme({ base: "auto", sky: "vivid", colors: {} }))).toBe("light");
      expect(bootAt("2023-04-19T21:00:00-05:00", withTheme({ base: "auto", sky: "vivid", colors: {} }))).toBe("dark");
    });

    it("takes the place from the address when a link has one, and Norman before any place was picked", () => {
      expect(bootAt("2023-04-19T19:35:00-05:00", at(35.22, -97.44), "?mode=daily&lat=51.5000&lon=-0.1200&name=London")).toBe("dark");
      expect(bootAt("2023-04-19T19:35:00-05:00", sky)).toBe("light");
      expect(THEME_BOOT_SCRIPT).toContain(`{lat:${DEFAULT_LOCATION.lat},lon:${DEFAULT_LOCATION.lon}}`);
    });

    it("agrees with what the app picks a moment later, anywhere and at any time", () => {
      let seed = 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 1500; i++) {
        const [lat, lon, ms] = [rnd() * 180 - 90, rnd() * 360 - 180, Date.UTC(2024, 0, 1) + rnd() * 4 * 365 * 86_400_000];
        vi.useFakeTimers({ now: ms });
        expect(boot(at(lat, lon)).dataset.theme, `${lat} ${lon} ${new Date(ms).toISOString()}`).toBe(sunTheme(ms, lat, lon));
      }
    });
  });

  it("gives the browser's bar the frame's colour", () => {
    const setting = (theme: string) => ({ "stormcentral:v1": { state: { theme } } });
    expect(boot(setting("light")).bar).toBe(FRAME_COLOR.light);
    expect(boot(setting("dark")).bar).toBe(FRAME_COLOR.dark);
    expect(boot(withTheme({ base: "dark", colors: { "surface-1": "#282a36", ink: "#f8f8f2" } })).bar).toBe("#282a36");
    expect(boot(withTheme({ base: "light", colors: { "surface-1": "#ffffff", ink: "#111111" } })).bar).toBe("#111111");
    expect(boot(withTheme({ base: "light", colors: { "surface-1": "#eff1f5", ink: "#4c4f69" } })).bar).toBe("color-mix(in srgb, #4c4f69 45%, #000000)");
  });
});

describe("paletteOf", () => {
  it("goes by the theme's own colours, not by the half of the day", () => {
    for (const theme of ["dark", "light"] as const) {
      expect(paletteOf("#282a36", "#f8f8f2", theme)).toBe("dark");
      expect(paletteOf("#fbf9f4", "#1d1b17", theme)).toBe("light");
      expect(paletteOf("#eff1f5", "#4c4f69", theme)).toBe("soft");
    }
  });
  it("takes the built-in theme for what is left out", () => {
    expect(paletteOf(undefined, undefined, "dark")).toBe("dark");
    expect(paletteOf(undefined, undefined, "light")).toBe("light");
    expect(paletteOf("#1e1e2e", undefined, "dark")).toBe("dark");
    expect(paletteOf(undefined, "#5c5f77", "light")).toBe("soft");
  });
});

describe("computedToHex", () => {
  it("reads the ways a browser writes a computed colour", () => {
    expect(computedToHex("rgb(18, 33, 60)")).toBe("#12213c");
    expect(computedToHex("rgba(18, 33, 60, 1)")).toBe("#12213c");
    expect(computedToHex("color(srgb 0.0705882 0.129412 0.235294)")).toBe("#12213c");
    expect(computedToHex("color(srgb 1.2 -0.1 0 / 0.5)")).toBe("#ff0000");
    expect(computedToHex("oklab(0.5 0 0)")).toBeNull();
    expect(computedToHex("")).toBeNull();
  });
});
