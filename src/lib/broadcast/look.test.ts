import { describe, expect, it } from "vitest";
import { cleanLook, DEFAULT_LOOK, savedLook } from "./look";
import { isDefault, LOWER_KEYS, TICKER_KEYS } from "./look-keys";

describe("broadcast look", () => {
  it("keeps what's valid and drops the rest", () => {
    const look = cleanLook({
      lowerTitle: "  Severe weather coverage ",
      lowerBg: "#123ABC",
      lowerColor: "red",
      lowerOpacity: 3,
      lowerSize: "xl",
      tickerSpeed: "fast",
      tickerLabelColor: null,
      tickerMessage: "x".repeat(500),
      tickerCodes: "no",
    });
    expect(look.lowerTitle).toBe("Severe weather coverage ");
    expect(look.lowerBg).toBe("#123abc");
    expect(look.lowerColor).toBeNull();
    expect(look.lowerOpacity).toBe(1);
    expect(look.lowerSize).toBe("m");
    expect(look.tickerSpeed).toBe("fast");
    expect(look.tickerMessage).toHaveLength(140);
    expect(look.tickerCodes).toBe(false);
    expect(cleanLook(null)).toEqual(DEFAULT_LOOK);
  });

  it("applies a partial change on top of the current look", () => {
    const now = cleanLook({ tickerBg: "#222222" });
    expect(cleanLook({ tickerLarge: true }, now)).toMatchObject({ tickerBg: "#222222", tickerLarge: true });
    expect(cleanLook({ lowerColor: null }, cleanLook({ lowerColor: "#00ff00" })).lowerColor).toBeNull();
  });

  describe("saved before the picture was redrawn", () => {
    // What every device that opened Broadcast mode has saved.
    const old = {
      lowerTitle: "",
      lowerSubtitle: "",
      lowerColor: null,
      lowerBg: "#0e1424",
      lowerOpacity: 0.86,
      lowerText: "#f4f6fb",
      lowerSize: "m",
      lowerSquare: false,
      lowerCompact: false,
      tickerLabel: "",
      tickerLabelColor: null,
      tickerBg: "#050810",
      tickerText: "#e8ecf4",
      tickerSpeed: "normal",
      tickerLarge: false,
      tickerCodes: true,
      tickerMessage: "",
    };

    it("is the new look when nothing was changed", () => {
      expect(savedLook(old)).toEqual(DEFAULT_LOOK);
      expect(savedLook(undefined)).toEqual(DEFAULT_LOOK);
    });

    it("keeps everything that was", () => {
      const mine = savedLook({ ...old, lowerTitle: "Severe coverage", lowerBg: "#003300", lowerColor: "#ffd400", tickerMessage: "drycreek.example", tickerLarge: true, tickerCodes: true });
      expect(mine).toEqual({ ...DEFAULT_LOOK, lowerTitle: "Severe coverage", lowerBg: "#003300", lowerColor: "#ffd400", tickerMessage: "drycreek.example", tickerLarge: true });
    });

    it("keeps a ticker that runs for whoever set its speed", () => {
      expect(savedLook({ ...old, tickerSpeed: "slow" })).toMatchObject({ tickerMode: "scroll", tickerSpeed: "slow" });
      expect(savedLook({ ...old, tickerSpeed: "fast" })).toMatchObject({ tickerMode: "scroll", tickerSpeed: "fast" });
    });

    it("leaves a new look alone, also where someone picks a color that used to be the default", () => {
      const mine = { ...DEFAULT_LOOK, lowerBg: "#0e1424", tickerCodes: true, tickerSpeed: "slow" };
      expect(savedLook(mine)).toEqual(mine);
    });
  });

  it("knows when a section is back to the default", () => {
    expect(isDefault(DEFAULT_LOOK, LOWER_KEYS)).toBe(true);
    const changed = cleanLook({ tickerSpeed: "slow" });
    expect(isDefault(changed, LOWER_KEYS)).toBe(true);
    expect(isDefault(changed, TICKER_KEYS)).toBe(false);
  });
});
