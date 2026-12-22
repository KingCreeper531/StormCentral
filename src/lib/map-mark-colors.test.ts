import { describe, expect, it } from "vitest";
import { FEATURED_THEMES } from "./addons/featured";
import { BUILT_IN_MARKS, casingFor, contrast, markColors, parseColor, placeDot } from "./map-mark-colors";

describe("parseColor", () => {
  it("reads what browsers compute", () => {
    expect(parseColor("#12213c")).toEqual([18, 33, 60]);
    expect(parseColor("#fff")).toEqual([255, 255, 255]);
    expect(parseColor("rgb(18, 33, 60)")).toEqual([18, 33, 60]);
    expect(parseColor("rgba(18, 33, 60, 0.5)")).toEqual([18, 33, 60]);
    expect(parseColor("color(srgb 1 0.5 0)")).toEqual([255, 127.5, 0]);
    expect(parseColor("oklch(0.5 0.1 200)")).toBeNull();
    expect(parseColor("")).toBeNull();
  });
});

describe("marks in every theme", () => {
  it("fall back to the built-in frame when a token is missing", () => {
    expect(markColors({}).frame).toBe(BUILT_IN_MARKS.frame);
    expect(markColors({ frame: "color(srgb 0 0 0)", ink: "#fff" })).toMatchObject({ frame: "#000000", ink: "#ffffff" });
  });
  it("never let the signs disappear into their tiles", () => {
    // What a Windows contrast theme, or an add-on with one colour for both, would give.
    expect(markColors({ frame: "rgb(255, 255, 255)", ink: "rgb(255, 255, 255)", accent: "rgb(255, 255, 255)" })).toEqual(BUILT_IN_MARKS);
    expect(markColors({ frame: "#777777", ink: "#999999" })).toEqual(BUILT_IN_MARKS);
  });
  it("are the theme's own colours, and read in every one of them", () => {
    const themed = FEATURED_THEMES.filter((t) => t.colors["surface-1"] && t.colors.ink);
    expect(themed.length).toBeGreaterThan(10);
    for (const t of themed) {
      // As the frame tokens are derived: a dark theme's frame is its panels, a light one's is its ink.
      const [dark, light] = t.base === "light" ? [t.colors.ink!, t.colors["surface-1"]!] : [t.colors["surface-1"]!, t.colors.ink!];
      const c = markColors({ frame: dark, ink: light, accent: t.colors.accent });
      expect([t.name, contrast(c.frame, c.ink) >= 4.5, contrast(c.dot, c.ink) >= 3]).toEqual([t.name, true, true]);
    }
    expect(contrast(BUILT_IN_MARKS.frame, BUILT_IN_MARKS.ink)).toBeGreaterThanOrEqual(4.5);
  });
  it("the place marker's centre stands out on its disc", () => {
    for (const accent of ["#5b9cf6", "#2563d4", "#4db8ff", "#88c0d0", "#bd93f9", "#ff8a4c", "#7cc77a", "#ffffff"])
      expect(contrast(placeDot(accent, "#f3f6fc", "#12213c"), "#f3f6fc")).toBeGreaterThanOrEqual(3);
    // An accent that's dark enough stays the theme's own.
    expect(placeDot("#2563d4", "#f3f6fc", "#12213c")).toBe("#2563d4");
  });
});

describe("casingFor", () => {
  it("is white around red and dark hazards, dark around pale ones", () => {
    expect(casingFor("#FF0000")).toBe("#ffffff"); // tornado
    expect(casingFor("#8B0000")).toBe("#ffffff"); // flash flood
    expect(casingFor("#FFA500")).toBe("#000000"); // severe thunderstorm
    expect(casingFor("#FFFF00")).toBe("#000000");
  });
});
