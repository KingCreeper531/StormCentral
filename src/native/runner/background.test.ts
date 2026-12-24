import vm from "node:vm";
import { buildSync } from "esbuild";
import { describe, expect, it } from "vitest";
import stories from "../../lib/alerting/warning-checks.json";

interface Story {
  name: string;
  level?: string;
  noted?: { ends: object; levels: object };
  messages: Record<string, { event: string }>;
  called?: Record<string, string>;
  checks: { at: string; places: Record<string, string[]>; tells: Record<string, string[]> }[];
}

// As scripts/build-native.mjs builds it.
const [file] = buildSync({ entryPoints: ["src/native/runner/background.ts"], bundle: true, write: false, format: "iife", target: "es2019", platform: "neutral", mainFields: ["module", "main"] }).outputFiles;

/** The built runner in an engine with the language alone and what Capacitor adds: no DOM, Intl, URL or AbortSignal. */
function start(kv: Map<string, string>, features: (url: string) => object[] | undefined, told: (title: string) => void, now: () => number, updated?: string) {
  const on: Record<string, (resolve: () => void, reject: (why: unknown) => void) => void> = {};
  const context = vm.createContext({
    console: { log() {} },
    setTimeout,
    clearTimeout,
    now,
    CapacitorKV: { get: (k: string) => ({ value: kv.get(k) ?? null }), set: (k: string, v: string) => void kv.set(k, v) },
    CapacitorNotifications: { schedule: (list: { title: string }[]) => list.forEach((n) => told(n.title)) },
    addEventListener: (event: string, handler: (typeof on)[string]) => (on[event] = handler),
    fetch: async (url: string) => (url.includes("api.weather.gov") ? { status: 200, json: async () => ({ features: features(url), updated }) } : { status: 503 }),
  });
  vm.runInContext("delete globalThis.Intl; Date.now = now;", context);
  vm.runInContext(file!.text, context);
  return () => new Promise<void>((resolve, reject) => on.check!(resolve, reject));
}

describe("the Android background runner", () => {
  it.each([...stories.real, ...stories.made] as unknown as Story[])("starts and checks warnings: $name", async ({ messages, checks, called = {}, level = "warnings", noted }) => {
    let now = 0;
    let listed: Record<string, string[]> = {};
    const told: string[] = [];
    const expected: string[] = [];
    const config = { places: [{ id: "home", name: "Home", lat: 40.1, lon: -96.1 }, { id: "cabin", name: "Cabin", lat: 45.2, lon: -94.5 }], rules: [], settings: { enabled: true, level }, units: { temp: "F", wind: "mph" }, drone: {}, lang: "en" };
    const kv = new Map([["config", JSON.stringify(config)]]);
    if (noted) kv.set("seen-alerts", JSON.stringify(noted.ends)).set("seen-alert-levels", JSON.stringify(noted.levels));
    const check = start(kv, (url) => (listed[url.includes("point=40.1") ? "home" : "cabin"] ?? []).map((m) => ({ geometry: null, properties: messages[m] })), (title) => told.push(`${now} ${title}`), () => now);
    for (const { at, places, tells } of checks) {
      listed = places;
      for (const later of [0, 60_000]) {
        now = Date.parse(at) + later;
        await check();
      }
      for (const [id, name] of [["home", "Home"], ["cabin", "Cabin"]] as const) expected.push(...(tells[id] ?? []).map((m) => `${Date.parse(at)} ${called[m] ?? messages[m]!.event}: ${name}`));
    }
    expect(told).toEqual(expected);
  });

  const NOW = Date.parse("2026-05-20T21:00:00Z");
  const HOME = { places: [{ id: "home", name: "Home", lat: 40.1, lon: -96.1 }], rules: [], settings: { enabled: true, level: "warnings" }, units: { temp: "F", wind: "mph" }, drone: {}, lang: "en" };
  const tornado = { geometry: null, properties: { id: "a", event: "Tornado Warning", messageType: "Alert", sent: "2026-05-20T21:00:00Z", expires: "2026-05-20T21:45:00Z", ends: "2026-05-20T21:45:00Z", parameters: { VTEC: ["/O.NEW.KOAX.TO.W.0029.260520T2100Z-260520T2145Z/"] } } };

  it("tells about a warning that's in effect on a phone whose clock is far ahead", async () => {
    for (const ahead of [0, 1, 3, 24]) {
      const told: string[] = [];
      const kv = new Map([["config", JSON.stringify(HOME)], ["widget", JSON.stringify({ place: { name: "Home", lat: 40.1, lon: -96.1 }, unit: "F", now: null, alert: null })]]);
      const check = start(kv, () => [tornado], (title) => told.push(title), () => NOW + ahead * 3_600_000, "2026-05-20T20:58:00Z");
      await check();
      await check();
      expect(told, `${ahead} hours ahead`).toEqual(["Tornado Warning: Home"]);
      // And on the widget, which works out by the phone's clock whether it's over.
      const { alert } = JSON.parse(kv.get("widget")!) as { alert: { event: string; until: string; fast?: number } };
      expect(alert.event).toBe("Tornado Warning");
      expect(Date.parse(alert.until)).toBeGreaterThan(NOW + ahead * 3_600_000 - (alert.fast ?? 0));
    }
  });

  it("takes an answer without a list as none", async () => {
    const alert = { event: "Tornado Warning", until: "2026-05-20T21:45:00Z" };
    for (const answer of [undefined, []]) {
      const kv = new Map([["config", JSON.stringify(HOME)], ["widget", JSON.stringify({ place: { name: "Home", lat: 40.1, lon: -96.1 }, unit: "F", now: null, alert })]]);
      await start(kv, () => answer, () => {}, () => NOW)();
      expect(JSON.parse(kv.get("widget")!).alert).toEqual(answer ? null : alert);
    }
  });
});
