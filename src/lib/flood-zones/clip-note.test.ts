import { describe, expect, it } from "vitest";
import { translator } from "../i18n/core";
import { floodClipNote } from "./clip-note";
import { ZONE } from "./mask";
import { emptyView } from "./view-state";

const t = translator("en");
const bits = (...zones: number[]) => zones.reduce((all, z) => all | (1 << z), 0);

describe("floodClipNote", () => {
  it("says what the patterns are and that they aren't today's flood", () => {
    expect(floodClipNote(emptyView("dark", { close: true, zones: bits(ZONE.high, ZONE.other) }), t)).toEqual(["Stripes: high flood risk on FEMA's map, not today's flood", "Flash floods happen outside these zones too"]);
    expect(floodClipNote(emptyView("dark", { close: true, zones: bits(ZONE.levee, ZONE.unknown, ZONE.none) }), t)).toHaveLength(4);
  });

  it("says so when some are missing, and nothing when none are drawn", () => {
    expect(floodClipNote(emptyView("dark", { close: true, failed: "some" }), t)).toEqual(["Some flood zones didn't load."]);
    expect(floodClipNote(emptyView("dark"), t)).toEqual([]);
    expect(floodClipNote(null, t)).toEqual([]);
  });
});
