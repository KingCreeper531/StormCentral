import { describe, expect, it } from "vitest";
import { translator } from "@/lib/i18n/core";
import { selectionLine, selectionTitle, type ActiveSelection } from "./radar-selection";

const t = translator("en");
const storm = { kind: "storm", id: "al052024", storm: { classification: "HU", name: "Milton" } } as unknown as ActiveSelection;
const advisory = { kind: "advisory", id: "a", advisory: { kind: "convective", hazard: "convective" } } as unknown as ActiveSelection;
const post = (place: string | null) => ({ kind: "post", id: "p", post: { category: "hail", place } }) as unknown as ActiveSelection;

describe("the name of what was tapped on the map", () => {
  it("is short until its details are there, and whole with them", async () => {
    expect(selectionTitle(storm, t)).toBe("Milton");
    expect(selectionTitle(advisory, t)).toBe("Aviation weather");
    expect([selectionLine(post("Norman, OK"), t), selectionLine(post(null), t)]).toEqual(["Norman, OK", ""]);
    await import("./selection-detail");
    expect(selectionTitle(storm, t)).toBe("Hurricane Milton");
    expect(selectionTitle(advisory, t)).toBe("Convective SIGMET · Thunderstorms");
    expect(selectionLine(post("Norman, OK"), t)).toMatch(/^Hail.*, Norman, OK$/);
    expect(selectionLine(post(null), t)).toMatch(/^Hail/);
  });
});
