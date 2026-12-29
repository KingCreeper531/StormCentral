import { afterEach, expect, it, vi } from "vitest";
import "./i18n/all";
import "./civil-orders-known";
import { readdirSync, readFileSync } from "node:fs";
import file from "./alerting/civil-orders-checks.json";
import { checkWarnings, type EngineIO } from "./alerting/engine";
import { widgetSnapshot } from "./alerting/widget";
import type { WatchConfig } from "./alerting/types";
import { normalizeAlert, type RawAlertFeature } from "./alerts";
import { civilOrder } from "./civil-orders";
import { translator } from "./i18n/core";
import { nameInFull } from "./i18n/alert-name";
import { byUrgency, openingState } from "./opening";
import { slabLevel, urgency } from "./warning-advice";
import { UNIT_PRESETS } from "./weather/units";

const NOW = Date.parse("2026-05-20T21:00:00Z");
const HOME = { id: "home", name: "Home", lat: 35.22, lon: -97.44 };
const ORDER = "THE FOLLOWING MESSAGE IS TRANSMITTED AT THE REQUEST OF THE COUNTY. A MANDATORY EVACUATION HAS BEEN ORDERED FOR SOUTHTOWN.";
const alert = (id: string, event: string, description = "", more: object = {}) =>
  normalizeAlert({ type: "Feature", geometry: null, properties: { id, event, severity: "Unknown", sent: "2026-05-20T20:50:00Z", expires: "2026-05-21T01:00:00Z", description, parameters: {}, status: "Actual", messageType: "Alert", areaDesc: "Cleveland, OK", ...more } } as unknown as RawAlertFeature);

afterEach(() => void vi.useRealTimers());

it.each(file.cases)("$from: $is", ({ event, headline, text, is, says }) => {
  expect(civilOrder(event, headline, text)).toEqual(is ? { is, says } : null);
});

it("stands with the orders, by a name of its own only where the text says that it's ordered", () => {
  const t = translator("en");
  const [ordered, told, shelter, lifted, water] = [ORDER, "RESIDENTS SHOULD EVACUATE IMMEDIATELY.", "SHELTER IN PLACE NOW.", "THE EVACUATION ORDER HAS BEEN LIFTED.", "BOIL YOUR WATER."].map((s, i) => alert(`c${i}`, "Civil Emergency Message", s)) as [ReturnType<typeof alert>, ...ReturnType<typeof alert>[]];
  expect([ordered, told, shelter, lifted, water].map((a) => [nameInFull(a!, t), slabLevel(a!)])).toEqual([
    ["Evacuation Ordered", "orange"],
    ["Civil Emergency Message", "orange"],
    ["Civil Emergency Message", "orange"],
    ["Civil Emergency Message", null],
    ["Civil Emergency Message", null],
  ]);
  expect(nameInFull(ordered, translator("es"))).toBe("Orden de evacuación");
  expect(urgency(ordered)).toBe(urgency(alert("e", "Evacuation Immediate")));
  const all = [alert("w", "Tornado Watch", "", { severity: "Extreme" }), lifted!, ordered, alert("s", "Severe Thunderstorm Warning", "", { severity: "Severe" })];
  expect([...all].sort(byUrgency).map((a) => a.id)).toEqual(["s", "c0", "w", "c3"]);
  expect(widgetSnapshot(HOME, "F", null, [all[0]!, ordered], NOW).alert?.event).toBe("Evacuation Ordered");
  const o = openingState({ place: HOME, local: [all[0]!, ordered], national: [], country: { at: NOW, whole: true }, unknown: false, checkedAt: NOW } as never, { t, units: UNIT_PRESETS.imperial, now: NOW, timeZone: "America/Chicago" } as never);
  expect([o.warning?.alert.id, o.warning?.action]).toEqual(["c0", "Follow local officials now"]);
});

it("is told again once it orders people to leave, and with a sound when that is lifted: a sentence misread must never cost it", async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const kv = new Map<string, string>(), notes: string[] = [];
  const cfg = { settings: { enabled: true, level: "warnings", watchCurrent: false, custom: false }, places: [HOME], rules: [], units: UNIT_PRESETS.imperial, drone: { altitudeM: 0, profileId: "" } } as unknown as WatchConfig;
  const look = (...list: ReturnType<typeof alert>[]) =>
    checkWarnings(cfg, { now: () => NOW, fetchAlerts: async () => list, kvGet: (k: string) => kv.get(k) ?? null, kvSet: (k: string, v: string) => void kv.set(k, v), notify: async (n: { title: string; body: string; silent?: boolean }) => (notes.push(`${n.title}. ${n.body}${n.silent ? " (silent)" : ""}`), true), replace: async () => {} } as unknown as EngineIO);
  const then = (id: string, text: string, ...before: string[]) => alert(id, "Civil Emergency Message", text, { references: before.map((identifier) => ({ identifier, sent: "2026-05-20T20:40:00Z" })) });
  await look(then("1", "THE RIVER IS RISING. BE PREPARED TO EVACUATE."));
  await look(then("2", ORDER, "1"));
  await look(then("3", ORDER, "1", "2"));
  await look(then("4", "THE EVACUATION ORDER HAS BEEN LIFTED.", "1", "2", "3"));
  expect(notes.map((n) => n.split(":")[0])).toEqual(["Civil Emergency Message", "Evacuation Ordered"]);
  expect(notes[1]).toContain("Follow local officials now.");
  expect(notes[1]).toContain("A MANDATORY EVACUATION HAS BEEN ORDERED FOR SOUTHTOWN.");
  // A message of its own that names none before it.
  await look(then("9", "THE EVACUATION ORDER HAS BEEN LIFTED."));
  expect(notes[2]).toMatch(/^Civil Emergency Message: Home.*LIFTED\.$/);
});

it("is known wherever alerts are read", () => {
  const without = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.|\/testing\//.test(f) && f !== "lib/alerts.ts")
    .filter((f) => {
      const code = readFileSync(`src/${f}`, "utf8");
      return /\b(?:readAlerts|normalizeAlerts?|asAlert)\(/.test(code) && !code.includes("civil-orders-known");
    });
  // The lifeboat has no room for it (scripts/lifeboat.test.ts): such a message has only its name and its text there.
  expect(without).toEqual(["lifeboat/ask.ts"]);
});

/** An order that isn't recognized still rings by its own name; one that was never given sends people out of their homes. */
it("takes nearly no sentence that lifts, denies or only thinks of an order for one", () => {
  const cases = readFileSync("research/civil-orders/made-up.txt", "utf8").split("\n").flatMap((line) => (/^[NFSLO]+\|/.test(line) ? [line.split("|") as [string, string]] : []));
  const said = cases.map(([right, text]) => {
    const is = civilOrder("Civil Emergency Message", "", text)?.is;
    return { right, text, is: is ? { ordered: "O", leave: "L", shelter: "S", lifted: "F" }[is] : "N" };
  });
  expect(said.filter((c) => /^[NF]+$/.test(c.right) && /[OL]/.test(c.is)).map((c) => c.text)).toEqual(["If the levee fails residents must evacuate.", "Evacuation orders are only given by the sheriff.", "The evacuation was ordered yesterday and ended this morning."]);
  // The rest are orders missed, or taken for a milder one.
  expect([cases.length, said.filter((c) => c.right.includes(c.is)).length]).toEqual([571, 492]);
});
