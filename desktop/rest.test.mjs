// @ts-check
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { note } from "./note.testing.mjs";

/** @type {{ title: string, on: Record<string, () => void> }[]} */
const told = [];
const answer = vi.fn();
vi.mock("electron", () => {
  class Notification {
    static isSupported = () => true;
    /** @type {Record<string, () => void>} */
    on_ = {};
    constructor(/** @type {{ title: string }} */ o) { told.push({ title: o.title, on: this.on_ }); }
    on(/** @type {string} */ k, /** @type {() => void} */ f) { this.on_[k] = f; }
    show() {}
    close() { this.on_.close?.(); }
  }
  return { Notification, net: { fetch: (/** @type {any[]} */ ...a) => answer(...a) }, powerMonitor: { on() {}, off() {} }, nativeImage: { createFromPath: () => ({}) }, Menu: {}, Tray: class {} };
});
const { createRest, READ, STAYS } = await import("./rest.mjs");

beforeAll(() => void execFileSync(process.execPath, ["scripts/build-watcher.mjs", "desktop/watch.js"], { stdio: "ignore" }), 60_000);
/** @type {string} */
let dir;
/** @type {(() => void) | undefined} */
let end;
beforeEach(() => ((dir = mkdtempSync(path.join(tmpdir(), "rest-"))), (told.length = 0), answer.mockReset()));
afterEach(() => (end?.(), rmSync(dir, { recursive: true })));

const KEY = "stormcentral:alerts:watching";
function app(/** @type {Record<string, string>} */ saved, more = {}) {
  let visible = false;
  let gone = false;
  const did = /** @type {string[]} */ ([]);
  const win = { isDestroyed: () => gone, isVisible: () => visible, webContents: { isLoading: () => false, isCurrentlyAudible: () => false, getURL: () => "https://storm.test/", executeJavaScript: async () => JSON.stringify(saved), ...more } };
  const file = path.join(dir, "told.json");
  const make = () => createRest({ window: () => /** @type {any} */ (win), mayGo: () => true, origin: () => "https://storm.test", putAway: () => ((gone = true), did.push("away")), bringBack: () => did.push("back"), open: () => did.push("open"), tray: () => did.push("tray"), refused: () => did.push("refused"), log: (l) => did.push(l), file, after: 5 });
  const rest = make();
  end = () => rest.shown();
  return { rest, make, did, file, show: () => (visible = true) };
}
const wait = (/** @type {() => unknown} */ is) => vi.waitFor(() => expect(is()).toBeTruthy(), { timeout: 5000, interval: 10 });
const list = (/** @type {object[]} */ ...features) => new Response(JSON.stringify({ type: "FeatureCollection", updated: new Date(Date.now() - 20_000).toISOString(), features }));
function tornado() {
  const at = (/** @type {number} */ min) => new Date(Date.now() + min * 60_000).toISOString();
  const id = "urn:oid:2.49.0.1.840.0.rest.001.1";
  return { id, type: "Feature", geometry: { type: "Polygon", coordinates: [[[-96.2, 36], [-95.8, 36], [-95.8, 36.3], [-96.2, 36.3], [-96.2, 36]]] }, properties: { id, areaDesc: "Tulsa, OK", event: "Tornado Warning", severity: "Extreme", certainty: "Observed", urgency: "Immediate", status: "Actual", messageType: "Alert", sent: at(-1), effective: at(-1), onset: at(-1), expires: at(40), ends: at(40), headline: "", description: "A tornado.", instruction: "Take cover now.", senderName: "NWS Tulsa OK", affectedZones: [], references: [], parameters: {} } };
}

it("puts the page away, tells of a warning, and hands on what was told", async () => {
  answer.mockImplementation(async (url) => (String(url).startsWith("https://api.weather.gov/alerts") ? list(tornado()) : new Response("{}", { status: 404 })));
  const a = app({ [KEY]: JSON.stringify(note()) });
  a.rest.hidden();
  await wait(() => told.length);
  expect(a.did).toContain("away");
  expect(told.map((t) => t.title)).toEqual(["Tornado Warning: Tulsa, OK"]);
  told[0]?.on.click?.();
  expect(a.did).toContain("open");
  await wait(() => existsSync(a.file));
  // Only its own server hears who's signed in.
  for (const [url, o] of answer.mock.calls) expect(o.credentials).toBe(String(url).startsWith("https://storm.test/") ? "include" : "omit");
  a.rest.shown();
  // Also when the app ended in between.
  const kept = a.make().take();
  expect(Object.keys(kept)).toContain("stormcentral:alerts:kv:seen-alerts");
  expect(existsSync(a.file)).toBe(false);
});

it("a notification stays in hand when the page is back: it can be pressed, and the next watcher knows of it", async () => {
  answer.mockImplementation(async (url) => (String(url).startsWith("https://api.weather.gov/alerts") ? list(tornado()) : new Response("{}", { status: 404 })));
  const a = app({ [KEY]: JSON.stringify(note()) });
  a.rest.hidden();
  await wait(() => told.length);
  a.rest.shown();
  expect(a.rest.showing()).toHaveLength(1);
  told[0]?.on.click?.();
  expect(a.did).toContain("open");
  expect(a.rest.showing()).toHaveLength(0);
});

it("a warning that Windows refuses isn't noted as told, and the app hears of it", async () => {
  answer.mockImplementation(async (url) => (String(url).startsWith("https://api.weather.gov/alerts") ? list(tornado()) : new Response("{}", { status: 404 })));
  const a = app({ [KEY]: JSON.stringify(note()) });
  a.rest.hidden();
  await wait(() => told.length);
  /** @type {any} */ (told[0]?.on).failed?.({}, "Settings prevent the notification from being delivered.");
  await wait(() => a.did.includes("refused"));
  await wait(() => a.did.some((l) => /looked for warnings/.test(l)));
  a.rest.shown();
  await new Promise((r) => setTimeout(r, 20));
  expect(a.rest.take()["stormcentral:alerts:kv:seen-alerts"] ?? "{}").toBe("{}");
  expect(a.rest.showing()).toEqual([]);
});

it("what was shown the moment before the page comes back counts as told", async () => {
  answer.mockImplementation(async (url) => (String(url).startsWith("https://api.weather.gov/alerts") ? list(tornado()) : new Response("{}", { status: 404 })));
  const a = app({ [KEY]: JSON.stringify(note()) });
  a.rest.hidden();
  await wait(() => told.length);
  a.rest.shown();
  await new Promise((r) => setTimeout(r, 20));
  expect(a.rest.take()["stormcentral:alerts:kv:seen-alerts"]).toContain("@home");
});

it("from the moment its storage is read a page can't tell of anything, until it's to stay", () => {
  class Notification { static permission = "granted"; }
  const window = /** @type {any} */ ({ Notification });
  const run = (/** @type {string} */ code) => new Function("window", "localStorage", `return ${code}`)(window, { "stormcentral:alerts:v1": "{}", other: "x" });
  expect(JSON.parse(run(READ))).toEqual({ "stormcentral:alerts:v1": "{}" });
  expect(window.Notification.permission).toBe("denied");
  expect(() => new window.Notification("x")).toThrow();
  run(STAYS);
  expect(window.Notification).toBe(Notification);
});

it("keeps a page that leaves no note, plays something or is seen again", async () => {
  const none = app({});
  none.rest.hidden();
  await wait(() => none.did.some((l) => /so it stays/.test(l)));
  const loud = app({ [KEY]: JSON.stringify(note()) }, { isCurrentlyAudible: () => true });
  loud.rest.hidden();
  const seen = app({ [KEY]: JSON.stringify(note()) });
  seen.rest.hidden();
  seen.show();
  await new Promise((r) => setTimeout(r, 100));
  for (const a of [none, loud, seen]) expect(a.did).not.toContain("away");
  loud.rest.shown();
});

it("brings the page back when the watcher can't go on, and doesn't try again", async () => {
  answer.mockImplementation(async () => list());
  const a = app({ [KEY]: JSON.stringify({ ...note(), watch: { ...note().watch, places: "none" } }) });
  a.rest.hidden();
  await wait(() => a.did.includes("back"));
  expect(a.rest.isResting()).toBe(false);
  a.rest.hidden();
  await new Promise((r) => setTimeout(r, 60));
  expect(a.did.filter((d) => d === "away")).toHaveLength(1);
});

it("starts with nothing when the file can't be read", () => {
  writeFileSync(path.join(dir, "told.json"), "{");
  expect(app({}).rest.take()).toEqual({});
});
