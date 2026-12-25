import { expect, it } from "vitest";
import { floodLevel } from "./alerting/told";
import { normalizeAlert } from "./alerts";
import { toldOfRiver } from "./rivers-told";

const NOW = Date.parse("2026-12-25T11:00:00Z");
const flood = (place: string, level: string) =>
  normalizeAlert({
    geometry: null,
    properties: { id: place, event: "Flood Warning", severity: "Severe", sent: "2026-12-25T05:10:00-05:00", expires: "2026-12-25T17:30:00-05:00", description: `* WHAT...${level} flooding is forecast.\n\n* WHERE...Passaic River at ${place}.` },
  } as Parameters<typeof normalizeAlert>[0]);

it("a second gauge of a river that was told, and is no worse, makes no sound", () => {
  const [falls, brook] = [flood("Little Falls", "Moderate"), flood("Pine Brook", "Major")];
  expect(toldOfRiver(falls, [falls, brook], (b) => (b === brook ? floodLevel(b) : undefined), NOW)).toBe(true);
  expect(toldOfRiver(brook, [falls, brook], (b) => (b === falls ? floodLevel(b) : undefined), NOW)).toBe(false);
});

it("a flood that moves down the river is heard: the one told as major is minor by now", () => {
  const [falls, brook] = [flood("Little Falls", "Minor"), flood("Pine Brook", "Major")];
  expect(toldOfRiver(brook, [falls, brook], () => 2, NOW)).toBe(false);
});
