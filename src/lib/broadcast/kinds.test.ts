import { describe, expect, it } from "vitest";
import { AIR, airColors, airKind, contrast, inkOn, KINDS, looksLikeWarning, readable, stationPlate } from "./kinds";

const warning = (event: string, ...tags: string[]) => ({ event, tags });

describe("a leading warning's colour", () => {
  it("is its own official one", () => {
    expect(airKind(warning("Tornado Warning"))).toBe("tor");
    expect(airKind(warning("Extreme Wind Warning"))).toBe("tor");
    expect(airKind(warning("Severe Thunderstorm Warning", "DESTRUCTIVE"))).toBe("svr");
    expect(airKind(warning("Flash Flood Warning", "CONSIDERABLE"))).toBe("ffw");
  });
  it("is magenta for emergencies and particularly dangerous situations", () => {
    expect(airKind(warning("Tornado Warning", "TORNADO EMERGENCY", "OBSERVED"))).toBe("emg");
    expect(airKind(warning("Tornado Warning", "PDS"))).toBe("emg");
    expect(airKind(warning("Flash Flood Warning", "FLASH FLOOD EMERGENCY"))).toBe("emg");
  });
  it("is the NWS's own map colour for any other kind", () => {
    expect(airKind(warning("Winter Storm Warning"))).toBeNull();
    for (const color of ["#ff69b4", "#ffff00", "#8b0000", "#00ff7f", "#4169e1"]) {
      const c = airColors({ ...warning("Winter Storm Warning"), color });
      expect(c.slab).toBe(color);
      expect(contrast(c.ink, c.slab), color).toBeGreaterThan(4);
      expect(contrast(c.ink, c.action), color).toBeGreaterThan(4);
    }
    expect(airColors({ ...warning("Tornado Warning"), color: "#ff0000" })).toBe(KINDS.tor);
  });
  it("has letters that can be read on the box and on the row that says what to do", () => {
    for (const [kind, c] of Object.entries(KINDS)) {
      expect(contrast(c.ink, c.slab), kind).toBeGreaterThan(5);
      expect(contrast(c.ink, c.action), kind).toBeGreaterThan(5);
      // The bar's used-up part is told apart from the rest of it.
      expect(contrast(c.ink, c.spent), kind).toBeGreaterThan(3);
    }
  });
});

describe("colours people choose", () => {
  it("get letters that can be read on them", () => {
    for (const c of ["#c6f432", "#ffffff", "#000000", "#0f5f6b", "#fde047", "#7a7a7a", "#1d3055"]) expect(contrast(inkOn(c), c), c).toBeGreaterThan(4.3);
    expect(inkOn("#c6f432")).toBe(AIR.sign);
    expect(inkOn("#0f5f6b")).toBe("#ffffff");
  });
  it("keep their own letters when those can be read, and lose them when they can't", () => {
    expect(readable("#fde047", "#12213c")).toBe("#fde047");
    expect(readable("#1d3055", "#12213c")).toBe("#ffffff");
    expect(readable("#ffffff", "#c6f432")).toBe(AIR.sign);
  });
  it("are a thin line when they could pass for a warning", () => {
    for (const c of ["#e5162b", "#ff0000", "#c8102e", "#ff7a00", "#b84a00"]) expect(looksLikeWarning(c), c).toBe(true);
    for (const c of ["#c6f432", "#1d3055", "#0f5f6b", "#fde047", "#7a1fa2", "#8a8a8a", "#5a2a2a"]) expect(looksLikeWarning(c), c).toBe(false);
    expect(stationPlate("#e5162b")).toEqual({ fill: AIR.plate, ink: "#ffffff", mark: "#e5162b" });
    expect(stationPlate("#c6f432")).toEqual({ fill: "#c6f432", ink: AIR.sign, mark: null });
    expect(stationPlate("#c6f432", "line")).toEqual({ fill: AIR.plate, ink: "#ffffff", mark: "#c6f432" });
    // Storm Central's own navy needs no line.
    expect(stationPlate("#1d3055", "line").mark).toBeNull();
  });
});
