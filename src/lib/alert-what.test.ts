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
  expect(whatOf(EUREKA, "Coastal Flood Statement", "nws")?.what).toMatch(/moderate flooding.*20 to 24 feet\.$/);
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

const JACKSON =
  "At 1118 PM EDT, a confirmed large and extremely dangerous tornado was\nlocated near London, moving east at 55 mph.\n\nThis is a PARTICULARLY DANGEROUS SITUATION. TAKE COVER NOW!\n\nHAZARD...Damaging tornado.\n\nSOURCE...Radar confirmed tornado.\n\nIMPACT...You are in a life-threatening situation.";

it("never says less than the warning: its strongest sentence comes before the hazard", () => {
  expect(whatOf(JACKSON, "Tornado Warning", "nws")?.what).toBe("This is a PARTICULARLY DANGEROUS SITUATION. TAKE COVER NOW! Damaging tornado.");
  const emergency = JACKSON.replace("This is a PARTICULARLY", "TORNADO EMERGENCY for London and Corbin. This is a\nPARTICULARLY");
  expect(whatOf(emergency, "Tornado Warning", "nws")?.what).toBe("TORNADO EMERGENCY for London and Corbin. This is a PARTICULARLY DANGEROUS SITUATION. TAKE COVER NOW! Damaging tornado.");
  // Mayfield's storm, December 10, 2021: the dot in a place's name ends no sentence.
  const charles = JACKSON.replace("This is a PARTICULARLY", "TORNADO EMERGENCY for Dawson Springs and St. Charles. This is a \nPARTICULARLY").replace("Damaging", "Deadly");
  expect(whatOf(charles, "Tornado Warning", "nws")?.what).toBe("TORNADO EMERGENCY for Dawson Springs and St. Charles. This is a PARTICULARLY DANGEROUS SITUATION. TAKE COVER NOW! Deadly tornado.");
  const maybe = JACKSON.replace("This is a PARTICULARLY DANGEROUS SITUATION. TAKE COVER NOW!", "If this holds, a FLASH FLOOD EMERGENCY will be issued.");
  expect(whatOf(maybe, "Tornado Warning", "nws")?.what).toBe("Damaging tornado.");
  const derecho = "At 1 PM CDT, severe thunderstorms were near Ames.\n\nTHESE ARE DESTRUCTIVE STORMS FOR AMES AND NEVADA!\n\nHAZARD...80 mph wind gusts.\n\nSOURCE...Trained spotters.";
  expect(whatOf(derecho, "Severe Thunderstorm Warning", "nws")?.what).toBe("THESE ARE DESTRUCTIVE STORMS FOR AMES AND NEVADA! 80 mph wind gusts.");
  // Said of the past, or not at all, it's no reason; and a tag alone, without such a sentence, leaves the milder line out.
  const calm = JACKSON.replace("This is a PARTICULARLY DANGEROUS SITUATION. TAKE COVER NOW!", "This is no longer a particularly dangerous situation.");
  expect(whatOf(calm, "Tornado Warning", "nws")?.what).toBe("Damaging tornado.");
  const tagged = JACKSON.replace("This is a PARTICULARLY DANGEROUS SITUATION. TAKE COVER NOW!\n\n", "");
  expect(whatOf(tagged, "Tornado Warning", "nws", ["PDS"])).toBeNull();
  expect(whatOf(tagged, "Tornado Warning", "nws", ["OBSERVED"])?.what).toBe("Damaging tornado.");
  expect(whatOf(tagged.replace("Damaging", "Deadly"), "Tornado Warning", "nws", ["TORNADO EMERGENCY"])?.what).toBe("Deadly tornado.");
});

it("begins a rip current statement with the rip currents, which its bulletin calls a risk", () => {
  const text = "* WHAT...For the High Surf Advisory, large breaking waves of 8 to\n15 feet. For the High Rip Current Risk, life-threatening rip\ncurrent.\n\n* WHERE...St Croix.";
  expect(whatOf(text, "Rip Current Statement", "nws")?.what).toBe("For the High Rip Current Risk, life-threatening rip current.");
});

it("reads the offices' slips: a fourth dot, a line set in, a word parted at its hyphen", () => {
  expect(whatOf("HAZARD....Life-threatening flash flooding. Thunderstorms\n           producing flash flooding.\n\nSOURCE...Radar.", "Flash Flood Warning", "nws")?.what).toBe("Life-threatening flash flooding. Thunderstorms producing flash flooding.");
  expect(whatOf("* WHAT....Overtopping of exposed coastal roads and life-\nthreatening waves on west-\nfacing beaches.\n\n* WHERE...Here.", "Coastal Flood Warning", "nws")?.what).toBe("Overtopping of exposed coastal roads and life-threatening waves on west-facing beaches.");
  expect(whatOf("* WHAT...Life- threatening rip current and 3- to 4-foot, mid- to late-day waves.", "Rip Current Statement", "nws")?.what).toBe("Life-threatening rip current and 3- to 4-foot, mid- to late-day waves.");
});
