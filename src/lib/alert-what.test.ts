import { expect, it } from "vitest";
import { whatOf } from "./alert-what";

const EUREKA =
  "...COASTAL FLOOD WARNING REMAINS IN EFFECT FROM 9 AM THIS MORNING TO 3 PM PST THIS AFTERNOON...\n...HIGH SURF ADVISORY IN EFFECT FROM 1 PM SATURDAY TO 1 PM PST SUNDAY...\n\n* WHAT...For the Coastal Flood Warning, High astronomical tides\nwill cause moderate flooding in low lying areas along Humboldt Bay\nCoast. Up to one foot of saltwater inundation is possible. For the\nHigh Surf Advisory, large breaking waves of 20 to 24 feet.\n\n* WHERE...Coastal Northern Humboldt.";

it("takes what is happening from a bulletin of the National Weather Service", () => {
  expect(whatOf("* WHAT...West winds 30 to 50 mph with gusts up to 80 mph\nexpected.\n\n* WHERE...Central Laramie Range.", "High Wind Warning", "nws")).toEqual({ what: "West winds 30 to 50 mph with gusts up to 80 mph expected.", rest: "* WHERE...Central Laramie Range." });
  expect(whatOf("* WHAT...Minor flooding.\n* WHERE...The river.", "Flood Advisory", undefined)?.what).toBe("Minor flooding.");
});

it("takes only what is said of the warning that's opened, where one bulletin speaks for several", () => {
  expect(whatOf(EUREKA, "Coastal Flood Warning", "nws")?.what).toBe("For the Coastal Flood Warning, High astronomical tides will cause moderate flooding in low lying areas along Humboldt Bay Coast. Up to one foot of saltwater inundation is possible.");
  expect(whatOf(EUREKA, "High Surf Advisory", "nws")?.what).toBe("For the High Surf Advisory, large breaking waves of 20 to 24 feet.");
  // Named otherwise than any of them: all of it, rather than the wrong one or nothing.
  expect(whatOf(EUREKA, "Rip Current Statement", "nws")?.what).toMatch(/moderate flooding.*20 to 24 feet\.$/);
});

it("takes the hazard from a tornado or thunderstorm warning", () => {
  const text = "At 413 PM CST, a confirmed tornado was located near Mayfield, moving east at 55 mph.\n\nHAZARD...Damaging tornado and golf ball size hail.\n\nSOURCE...Radar confirmed tornado.\n\nIMPACT...Flying debris will be dangerous.";
  // Where the storm is and goes stands before it: Radar's first lines go on with that, not with the source.
  expect(whatOf(text, "Tornado Warning", "nws")).toEqual({ what: "Damaging tornado and golf ball size hail.", rest: "" });
});

it("takes Canada's in either language, with its lines as they are", () => {
  expect(whatOf("Windy conditions continue today.\n\nWhat:\nGusts of 60 to 70 km/h.\nIsolated outages possible.\n\nWhen:\nToday.", "wind warning", "eccc")).toEqual({ what: "Gusts of 60 to 70 km/h.\nIsolated outages possible.", rest: "When:\nToday." });
  expect(whatOf("Quoi :\nPluie parfois forte.\n\nQuand :\nAujourd'hui.", "Rainfall Warning", "eccc")?.what).toBe("Pluie parfois forte.");
});

it("gives nothing where the agency has no such paragraph", () => {
  for (const [text, source] of [["Patchy black ice is possible.", "nws"], ["* WHAT...\n\n* WHERE...Here.", "nws"], ["Water levels will rise.\n\nLocations: the coast.", "eccc"], ["* WHAT...Hail.", "spotter"], ["", "nws"]] as const) expect(whatOf(text, "Special Weather Statement", source)).toBeNull();
});
