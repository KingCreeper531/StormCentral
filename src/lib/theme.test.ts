import { describe, expect, it } from "vitest";
import { computedToHex, FRAME_COLOR, THEME_BOOT_SCRIPT } from "./theme";

/** Runs the pre-paint boot script against a stand-in document and storage; returns <html>'s state. */
function boot(stored: Record<string, unknown>) {
  const props: Record<string, string> = {};
  const root = { dataset: {} as Record<string, string>, style: { colorScheme: "", setProperty: (k: string, v: string) => (props[k] = v) } };
  const meta = { content: "", setAttribute: (_: string, v: string) => (meta.content = v) };
  const storage = { getItem: (k: string) => (k in stored ? JSON.stringify(stored[k]) : null) };
  const media = () => ({ matches: false });
  new Function("localStorage", "window", "matchMedia", "document", THEME_BOOT_SCRIPT)(storage, { matchMedia: media }, media, { documentElement: root, querySelectorAll: () => [meta] });
  return { dataset: root.dataset, props, bar: meta.content };
}

const withTheme = (theme: Record<string, unknown>) => ({
  "stormcentral:addons:v1": { state: { activeTheme: "t", themes: [{ id: "t", ...theme }] } },
});

describe("THEME_BOOT_SCRIPT", () => {
  it("puts a dot-matrix theme's font, icons and corners on <html> before the page paints", () => {
    const { dataset, props } = boot(withTheme({ base: "dark", font: "dot", icons: "dot", corners: "pill", colors: { canvas: "#000000", accent: "#ff3b3f" } }));
    expect(dataset).toMatchObject({ theme: "dark", font: "dot", icons: "dot", corners: "pill" });
    expect(props["--color-accent"]).toBe("#ff3b3f");
  });

  it("leaves the font alone for other themes, and for no theme", () => {
    expect(boot(withTheme({ base: "light", colors: { canvas: "#ffffff" } })).dataset).toEqual({ theme: "light", custom: "" });
    expect(boot({}).dataset).toEqual({ theme: "dark" });
  });

  it("marks a theme that sets colours, so its frame is right from the first paint, and not one that sets none", () => {
    expect(boot(withTheme({ base: "dark", colors: { "surface-1": "#282a36" } })).dataset.custom).toBe("");
    expect(boot(withTheme({ base: "light", colors: {}, sky: "vivid" })).dataset).not.toHaveProperty("custom");
    expect(boot(withTheme({ base: "light", colors: { ink: "red" } })).dataset).not.toHaveProperty("custom");
  });

  it("gives the browser's bar the frame's colour", () => {
    const setting = (theme: string) => ({ "stormcentral:v1": { state: { theme } } });
    expect(boot(setting("light")).bar).toBe(FRAME_COLOR.light);
    expect(boot(setting("dark")).bar).toBe(FRAME_COLOR.dark);
    expect(boot(withTheme({ base: "dark", colors: { "surface-1": "#282a36", ink: "#f8f8f2" } })).bar).toBe("#282a36");
    expect(boot(withTheme({ base: "light", colors: { "surface-1": "#ffffff", ink: "#111111" } })).bar).toBe("#111111");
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
