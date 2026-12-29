// @ts-check
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { note } from "./note.testing.mjs";

/** @type {{ title: string, on: Record<string, () => void> }[]} */
const told = [];
const answer = vi.fn();
let awake = () => {};
vi.mock("electron", () => {
  class Notification {
    static isSupported = () => true;
    /** @type {Record<string, () => void>} */
    on_ = {};
    constructor(/** @type {{ title: string }} */ o) { told.push({ title: o.title, on: this.on_ }); }
    on(/** @type {string} */ k, /** @type {() => void} */ f) { this.on_[k] = f; }
    show() {}
    close() {}
  }
  return { Notification, net: { fetch: (/** @type {any[]} */ ...a) => answer(...a) }, powerMonitor: { on: (/** @type {string} */ _, /** @type {() => void} */ f) => (awake = f), off() {} }, BrowserWindow: class {}, session: {}, nativeImage: { createFromPath: () => ({}) }, Menu: {}, Tray: class {} };
});
const { createRest, HANDED, READ, STAYS } = await import("./rest.mjs");
const { createNotes, parseNote } = await import("./notes.mjs");

beforeAll(() => void execFileSync(process.execPath, ["scripts/build-watcher.mjs", "desktop/watch.js"], { stdio: "ignore" }), 60_000);
/** @type {string} */
let dir;
/** @type {(() => void) | undefined} */
let end;
beforeEach(() => ((dir = mkdtempSync(path.join(tmpdir(), "rest-"))), (told.length = 0), answer.mockReset()));
afterEach(() => (vi.useRealTimers(), end?.(), rmSync(dir, { recursive: true })));

const KEY = "stormcentral:alerts:watching";
function app(/** @type {Record<string, string>} */ saved, more = {}) {
  let visible = false;
  let gone = false;
  const did = /** @type {string[]} */ ([]);
  const win = { isDestroyed: () => gone, isVisible: () => visible, webContents: { isLoading: () => false, isCurrentlyAudible: () => false, getURL: () => "https://storm.test/", executeJavaScript: async () => (saved[KEY] ? JSON.stringify(saved) : null), ...more } };
  const file = path.join(dir, "told.json");
  let may = true;
  const where = vi.fn(async () => /** @type {{ lat: number, lon: number } | null} */ ({ lat: 40.71, lon: -74.01 }));
  const notes = createNotes({ open: () => did.push("open"), refused: () => did.push("refused"), log: (l) => did.push(l) });
  const make = () => createRest({ window: () => (gone ? null : /** @type {any} */ (win)), mayGo: () => may, origin: () => "https://storm.test", putAway: () => ((gone = true), did.push("away")), bringBack: () => did.push("back"), notes, where, flush: () => did.push("flush"), tray: () => did.push("tray"), log: (l) => did.push(l), file, after: 5 });
  const rest = make();
  end = () => rest.end();
  return { rest, notes, where, make, did, file, show: () => (visible = true), may: (/** @type {boolean} */ is) => (may = is), /** The window made anew. @param {string} url */ again: (url) => ((win.webContents.getURL = () => url), (gone = false)) };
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
  const page = await a.rest.take();
  // Also when the app ended in between, or right after: the page's storage may not be written yet. It sees by the mark that it has them.
  const kept = await a.make().take();
  expect(kept).toEqual(page);
  expect(kept[HANDED]).toBeTruthy();
  expect(Object.keys(kept)).toContain("stormcentral:alerts:kv:seen-alerts");
});

it("a notification stays in hand when the page is back: it can be pressed, and the next watcher knows of it", async () => {
  answer.mockImplementation(async (url) => (String(url).startsWith("https://api.weather.gov/alerts") ? list(tornado()) : new Response("{}", { status: 404 })));
  const a = app({ [KEY]: JSON.stringify(note()) });
  a.rest.hidden();
  await wait(() => told.length);
  await a.rest.take();
  expect(a.notes.list()).toHaveLength(1);
  told[0]?.on.click?.();
  expect(a.did).toContain("open");
  expect(a.notes.list()).toHaveLength(0);
});

it("a warning that Windows refuses isn't noted as told, and the app hears of it", async () => {
  answer.mockImplementation(async (url) => (String(url).startsWith("https://api.weather.gov/alerts") ? list(tornado()) : new Response("{}", { status: 404 })));
  const a = app({ [KEY]: JSON.stringify(note()) });
  a.rest.hidden();
  await wait(() => told.length);
  /** @type {any} */ (told[0]?.on).failed?.({}, "Settings prevent the notification from being delivered.");
  await wait(() => a.did.includes("refused"));
  await wait(() => a.did.some((l) => /looked for warnings/.test(l)));
  expect((await a.rest.take())["stormcentral:alerts:kv:seen-alerts"] ?? "{}").toBe("{}");
  expect(a.notes.list()).toEqual([]);
});

it("what was shown the moment before the page comes back counts as told", async () => {
  answer.mockImplementation(async (url) => (String(url).startsWith("https://api.weather.gov/alerts") ? list(tornado()) : new Response("{}", { status: 404 })));
  const a = app({ [KEY]: JSON.stringify(note()) });
  a.rest.hidden();
  await wait(() => told.length);
  expect((await a.rest.take())["stormcentral:alerts:kv:seen-alerts"]).toContain("@home");
});

it("from the moment its storage is read a page can't tell of anything, until it's to stay", () => {
  class Notification { static permission = "granted"; }
  const window = /** @type {any} */ ({ Notification });
  const run = (/** @type {string} */ code) => new Function("window", "localStorage", `return ${code}`)(window, { [KEY]: "{}", other: "x" });
  expect(new Function("window", "localStorage", `return ${READ}`)(window, { "stormcentral:alerts:v1": "{}" })).toBe(null);
  expect(window.Notification).toBe(Notification);
  expect(JSON.parse(run(READ))).toEqual({ [KEY]: "{}" });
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
  loud.rest.end();
  // One that shows its notifications itself: nobody could take them down.
  const older = app({ [KEY]: JSON.stringify({ ...note(), appTells: false }) });
  older.rest.hidden();
  await wait(() => older.did.some((l) => /so it stays/.test(l)));
  expect(older.did).not.toContain("away");
});

const warned = async (/** @type {string} */ url) => (url.startsWith("https://api.weather.gov/alerts") ? list(tornado()) : new Response("{}", { status: 404 }));

it("doesn't put the page away while the app wouldn't stay without a window", async () => {
  const a = app({ [KEY]: JSON.stringify(note()) });
  a.may(false);
  a.rest.hidden();
  await new Promise((r) => setTimeout(r, 60));
  expect(a.did).not.toContain("away");
  a.may(true);
  await wait(() => a.did.includes("away"));
});

it("watches on until a page is there: one that can't be loaded takes nothing over", async () => {
  let out = false;
  answer.mockImplementation(async (url) => (out ? warned(String(url)) : list()));
  const a = app({ [KEY]: JSON.stringify(note()) });
  a.rest.hidden();
  await wait(() => a.did.includes("away"));
  // Opened without a connection, and closed again.
  a.rest.shown();
  a.again("data:text/html,offline");
  expect(a.rest.isResting()).toBe(true);
  a.rest.hidden();
  await wait(() => a.did.filter((d) => d === "away").length === 2);
  expect(a.rest.isResting()).toBe(true);
  // The page that says that the server isn't answering is the site's, and looks for nothing.
  await a.rest.take();
  expect(a.rest.isResting()).toBe(false);
  out = true;
  a.rest.notOurs();
  await wait(() => told.length);
  expect(a.rest.isResting()).toBe(true);
});

it("what the page told of can be pressed, changed and taken down when it's put away, and only one of the two tells", async () => {
  answer.mockImplementation(async (url) => (String(url).startsWith("https://api.weather.gov/alerts") ? list() : new Response("{}", { status: 404 })));
  const a = app({ [KEY]: JSON.stringify(note()) });
  const n = { tag: "stormcentral-7", title: "Tornado Warning: Tulsa, OK", body: "Until 4:45 PM.", silent: false, stays: true };
  expect(await a.rest.tell(n)).toBe(true);
  a.rest.hidden();
  await wait(() => a.did.includes("away"));
  expect(a.notes.list()).toMatchObject([{ tag: n.tag, title: n.title }]);
  expect(await a.rest.tell(n)).toBe(false);
  expect(told).toHaveLength(1);
  await a.rest.take();
  // Windows doesn't say that one is closed which the app takes down.
  a.notes.close(n.tag);
  expect(a.notes.list()).toEqual([]);
  const again = a.rest.tell(n);
  /** @type {any} */ (told[1]?.on).failed?.({}, "Settings prevent the notification from being delivered.");
  expect(await again).toBe(false);
  expect(a.notes.list()).toEqual([]);
  expect([parseNote(n), parseNote({ ...n, tag: "x" }), parseNote({ ...n, stays: 1 }), parseNote(null)]).toEqual([n, null, null, null]);
});

it("looks where the computer is, and lets the page follow it when nobody can say", async () => {
  answer.mockImplementation(async () => list());
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const saved = { [KEY]: JSON.stringify({ ...note(), follows: true }) };
  const a = app(saved);
  const pass = async (/** @type {number} */ ms) => { for (let i = 0; i < 20; i++) { await vi.advanceTimersByTimeAsync(ms / 20); await new Promise((r) => setImmediate(r)); } };
  a.rest.hidden();
  await pass(1000);
  expect(a.did).toContain("away");
  expect(a.where).toHaveBeenCalledTimes(0);
  await pass(181_000);
  expect(a.where).toHaveBeenCalledTimes(1);
  await pass(5_000);
  expect(a.rest.moved()).toBe(true);
  expect(JSON.parse(JSON.parse(readFileSync(a.file, "utf8")).here)).toMatchObject({ lat: 40.71, lon: -74.01, source: "gps" });
  // After a sleep it may be anywhere.
  awake();
  await pass(100);
  expect(a.where).toHaveBeenCalledTimes(2);
  a.where.mockResolvedValue(null);
  await pass(181_000);
  await pass(60_000);
  expect(a.did).not.toContain("back");
  await pass(61_000);
  expect(a.did).toContain("back");
  expect(a.rest.isResting()).toBe(true);
  a.again("https://storm.test/");
  await vi.waitFor(() => a.rest.take());
  a.rest.hidden();
  await pass(1000);
  expect(a.did.filter((d) => d === "away")).toHaveLength(1);
  // Opened and closed by somebody: it's tried anew.
  a.rest.shown();
  a.rest.hidden();
  await pass(1000);
  expect(a.did.filter((d) => d === "away")).toHaveLength(2);
});

it("asks at once where the computer is when a page came that isn't the app's: what that page left is from before", async () => {
  answer.mockImplementation(async () => list());
  const a = app({ [KEY]: JSON.stringify({ ...note(), follows: true }) });
  a.rest.hidden();
  await wait(() => a.did.includes("away"));
  a.again("https://storm.test/");
  await a.rest.take();
  expect(a.where).not.toHaveBeenCalled();
  a.rest.notOurs();
  await wait(() => a.where.mock.calls.length === 1);
  await wait(() => a.rest.moved());
});

it("takes a place only from an answer that's new and near enough", async () => {
  const { usable } = await import("./where.mjs");
  const at = { lat: 35.2, lon: -97.4, within: 10_000, at: 1_000_000 };
  expect(usable(at, 1_060_000)).toEqual({ lat: 35.2, lon: -97.4 });
  for (const bad of [{ ...at, within: 10_001 }, { ...at, at: 1 }, { ...at, lat: 95 }, { ...at, lon: "x" }, "code 2", null]) expect(usable(bad, 1_060_000)).toBe(null);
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

it("starts with nothing when the file can't be read", async () => {
  writeFileSync(path.join(dir, "told.json"), "{");
  expect(await app({}).rest.take()).toEqual({});
});

it("the page that comes back begins with what was told and where the computer is, once", () => {
  const code = readFileSync("desktop/preload.cjs", "utf8");
  /** @type {Record<string, string>} */
  const store = { "stormcentral:v1": JSON.stringify({ state: { mode: "severe", location: { lat: 36.154, lon: -95.9928, name: "Tulsa, OK", source: "gps" } }, version: 3 }), [KEY]: "{}", "stormcentral:alerts:kv:gone": "x" };
  const salina = { lat: 38.84, lon: -97.61, name: "Salina, KS", source: "gps" };
  const kept = { [HANDED]: "1", here: JSON.stringify(salina), "stormcentral:alerts:kv:seen-alerts": "{1}", "stormcentral:alerts:kv:gone": null };
  const load = () =>
    new Function("require", "location", "localStorage", "process", code)(
      () => ({ contextBridge: { exposeInMainWorld() {} }, ipcRenderer: { sendSync: () => kept } }),
      { protocol: "https:" },
      { getItem: (/** @type {string} */ k) => store[k] ?? null, setItem: (/** @type {string} */ k, /** @type {string} */ v) => (store[k] = v), removeItem: (/** @type {string} */ k) => delete store[k] },
      { platform: "win32" },
    );
  load();
  expect(JSON.parse(store["stormcentral:v1"] ?? "")).toEqual({ state: { mode: "severe", location: salina }, version: 3 });
  expect(Object.keys(store).sort()).toEqual([HANDED, "stormcentral:alerts:kv:seen-alerts", "stormcentral:v1"]);
  // Loaded again within those seconds: what it did since stands, also a place that somebody chose.
  store["stormcentral:v1"] = JSON.stringify({ state: { location: { ...salina, name: "Moore, OK", source: "search" } } });
  store["stormcentral:alerts:kv:seen-alerts"] = "{2}";
  load();
  expect(store["stormcentral:v1"]).toContain("Moore, OK");
  expect(store["stormcentral:alerts:kv:seen-alerts"]).toBe("{2}");
});
