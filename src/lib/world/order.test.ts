import { expect, it } from "vitest";
import type { Message } from "./cap";
import { inEffect } from "./in-effect";
import { foremost, gravity } from "./order";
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

it("the gravest is first also before it begins, and what holds already is named with it, whatever its level", () => {
  const [tonight, before] = [{ begins: "2026-12-29T21:00:00Z" }, { begins: "2026-12-29T06:00:00Z" }];
  const violet = w("violet", "Extreme", 4, { leads: true, ...tonight });
  const [red, later, orange, coming] = [w("red", "Severe", 3, { leads: true, ...before }), w("red later", "Severe", 3, { leads: true, ...tonight }), w("orange", "Moderate", 2, before), w("orange later", "Moderate", 2, tonight)];
  const says = (leads: boolean, ...here: WorldWarning[]) => Object.values(foremost(here, NOW, leads)).map((x) => x?.id);
  for (const leads of [true, false]) {
    expect(says(leads, violet, red, orange)).toEqual(["violet", "red"]);
    expect(says(leads, violet, later, red)).toEqual(["violet", "red"]);
    expect(says(leads, violet, later, orange)).toEqual(["violet", "orange"]);
    expect(says(leads, violet, later)).toEqual(["violet", undefined]);
    expect(says(leads, { ...violet, ...before }, red)).toEqual(["violet", undefined]);
    expect(says(leads)).toEqual([undefined, undefined]);
  }
  // Two countries' lists stand one after the other: a red of the second isn't behind a yellow of the first.
  const yellow = w("yellow", "Minor", 1, before);
  for (const leads of [true, false]) {
    expect(says(leads, later, yellow, red)).toEqual(["red later", "red"]);
    expect(says(leads, yellow, red)).toEqual(["red", undefined]);
    expect(says(leads, yellow, later)).toEqual(["red later", "yellow"]);
  }
  // Nothing of a level that leads: the page has no head, the closed sheet has both.
  expect(says(true, coming, w("yellow", "Minor", 1))).toEqual([undefined, undefined]);
  expect(says(false, coming, w("yellow", "Minor", 1))).toEqual(["orange later", "yellow"]);
});
