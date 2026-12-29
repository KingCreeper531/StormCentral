import { expect, it } from "vitest";
import type { Message } from "./cap";
import { inEffect } from "./in-effect";
import { gravity, leading } from "./order";
import type { WorldWarning } from "./types";

const NOW = Date.parse("2026-12-29T12:00:00Z");
const w = (id: string, severity: string, step?: number, more: Partial<WorldWarning> = {}) => ({ id, severity, level: step === undefined ? null : { step, word: "", color: "#000000" }, begins: null, sent: "2026-12-29T08:00:00Z", ...more }) as WorldWarning;

it("goes by the level, then by the issuer's word; one whose level can't be read isn't under all that have one", () => {
  const order = [w("violet", "Extreme", 4), w("red", "Unknown", 3), w("orange, severe", "Severe", 2), w("orange", "Moderate", 2), w("yellow", "Extreme", 1), w("none", "Minor", 0)];
  expect(order.toReversed().sort((a, b) => gravity(b) - gravity(a)).map((x) => x.id)).toEqual(order.map((x) => x.id));
  expect(gravity(w("?", "Extreme"))).toBeGreaterThan(gravity(w("red", "Severe", 3)));
  expect(gravity(w("?", "Unknown"))).toBeLessThan(gravity(w("yellow", "Minor", 1)));
});

it("the list of a country without levels has the gravest first, whenever it was sent: what is over the limit of shapes loses its own from the end", () => {
  const sent = { Moderate: "2026-12-29T11:00:00Z", Extreme: "2026-12-29T08:00:00Z", Severe: "2026-12-29T09:00:00Z" };
  const messages = Object.entries(sent).map(([severity, at]) => ({ id: severity, status: "Actual", type: "Alert", about: [], sent: Date.parse(at), subject: "", warnings: [{ warning: w(severity, severity, undefined, { sent: at }), exact: [], words: [], ends: NOW + 1, undrawn: false }] }) as unknown as Message);
  expect(inEffect(messages, { lists: "sent" }, NOW).out.map((o) => o.warning.id)).toEqual(["Extreme", "Severe", "Moderate"]);
});

it("the gravest leads a page also before it begins, and one that holds already is named with it", () => {
  const [tonight, before] = [{ begins: "2026-12-29T21:00:00Z" }, { begins: "2026-12-29T06:00:00Z" }];
  const violet = w("violet", "Extreme", 4, { leads: true, ...tonight });
  const [red, later, orange] = [w("red", "Severe", 3, { leads: true, ...before }), w("red later", "Severe", 3, { leads: true, ...tonight }), w("orange", "Moderate", 2, before)];
  const says = (...here: WorldWarning[]) => Object.values(leading(here, NOW)).map((x) => x?.id);
  expect(says(violet, red, orange)).toEqual(["violet", "red"]);
  expect(says(violet, later, red)).toEqual(["violet", "red"]);
  expect(says(violet, later, orange)).toEqual(["violet", undefined]);
  expect(says({ ...violet, ...before }, red)).toEqual(["violet", undefined]);
  expect(says(red, orange)).toEqual(["red", undefined]);
  expect(says(orange)).toEqual([undefined, undefined]);
});
