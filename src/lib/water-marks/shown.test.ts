import { expect, it } from "vitest";
import { crossingsState, speaksOfRoads } from "./shown";

const at = { wanted: true, coast: false, failed: false, marks: 0 };
it("under a flood warning something is said of the roads with a mark and without one, and a list that's missing before all", () => {
  expect(crossingsState({ ...at, marks: 3 })).toBe("some");
  expect(crossingsState(at)).toBe("unmarked");
  expect(crossingsState({ ...at, marks: 3, failed: true })).toBe("failed");
  expect(crossingsState({ ...at, wanted: false })).toBe("none");
  expect(crossingsState({ ...at, wanted: false, coast: true })).toBe("unmarked");
});

it.each([
  "* IMPACTS...At this level, widespread roadway flooding occurs in coastal and bayside communities. Many roads become\nimpassable.",
  "* IMPACTS...Numerous roads may be closed.",
  "resulting in a sufficient depth to close numerous roads and threaten homes and businesses.",
  "* IMPACTS...Many roads become impassable around high tide.",
])("a coastal flood warning that speaks of roads under water: %s", (text) => expect(speaksOfRoads(text)).toBe(true));
it.each(["Rough surf will produce beach erosion and debris. Some damage to vulnerable structures may occur.", "* WHAT...Flooding of up to one foot. * WHERE...Race Point Road.", "No roads are expected to flood.", ""])("and one that doesn't: %s", (text) => expect(speaksOfRoads(text)).toBe(false));
