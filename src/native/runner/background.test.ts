import vm from "node:vm";
import { buildSync } from "esbuild";
import { describe, expect, it } from "vitest";
import stories from "../../lib/alerting/warning-checks.json";

interface Story {
  name: string;
  level?: string;
  noted?: { ends: object; levels: object };
  messages: Record<string, { event: string }>;
  checks: { at: string; places: Record<string, string[]>; tells: Record<string, string[]> }[];
}

// As scripts/build-native.mjs builds it.
const [file] = buildSync({ entryPoints: ["src/native/runner/background.ts"], bundle: true, write: false, format: "iife", target: "es2019", platform: "neutral", mainFields: ["module", "main"] }).outputFiles;

/** The built runner in an engine with the language alone and what Capacitor adds: no DOM, Intl, URL or AbortSignal. */
function start(kv: Map<string, string>, features: (url: string) => object[], told: (title: string) => void, now: () => number) {
  const on: Record<string, (resolve: () => void, reject: (why: unknown) => void) => void> = {};
  const context = vm.createContext({
    console: { log() {} },
    setTimeout,
    clearTimeout,
    now,
    CapacitorKV: { get: (k: string) => ({ value: kv.get(k) ?? null }), set: (k: string, v: string) => void kv.set(k, v) },
    CapacitorNotifications: { schedule: (list: { title: string }[]) => list.forEach((n) => told(n.title)) },
    addEventListener: (event: string, handler: (typeof on)[string]) => (on[event] = handler),
    fetch: async (url: string) => (url.includes("api.weather.gov") ? { status: 200, json: async () => ({ features: features(url) }) } : { status: 503 }),
  });
  vm.runInContext("delete globalThis.Intl; Date.now = now;", context);
  vm.runInContext(file!.text, context);
  return () => new Promise<void>((resolve, reject) => on.check!(resolve, reject));
}

describe("the Android background runner", () => {
  it.each([...stories.real, ...stories.made] as unknown as Story[])("starts and checks warnings: $name", async ({ messages, checks, level = "warnings", noted }) => {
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
      for (const [id, name] of [["home", "Home"], ["cabin", "Cabin"]] as const) expected.push(...(tells[id] ?? []).map((m) => `${Date.parse(at)} ${messages[m]!.event}: ${name}`));
    }
    expect(told).toEqual(expected);
  });
});
