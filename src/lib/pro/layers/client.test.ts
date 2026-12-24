import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CutPart, CutParts, PartsResponse } from "../nexrad/protocol";
import { polarSweep } from "../nexrad/test-sweeps";
import { LayerEngine } from "./engine";
import type { LayerRequest, LayerResponse } from "./protocol";

const O = { radials: 36, gates: 40, gateKm: 1 };
/** What the decoder was asked for, and what it answers. */
const decoded: { url: string; angle: number; parts: CutPart[] }[] = [];
const broken = new Set<string>();
const unfinished = new Set<string>();
/** Scans whose wind hasn't come yet. */
const calm = new Set<string>();
/** Scans whose wind may still change, and how to say what became of it: other winds (m/s), or none. */
const open = new Map<string, ((wind: number | null) => void) | null>();
/** Scans that nobody looked at when they were asked for. */
const waits = new Set<string>();
const decodeParts = vi.fn(async (files: { url: string } | { urls: string[] }, angle: number, parts: CutPart[], _site?: object, changed?: { wanted: () => boolean; tell: (r: PartsResponse) => void }, patient?: boolean): Promise<PartsResponse> => {
  const url = "url" in files ? files.url : files.urls.at(-1)!;
  if (patient) waits.add(url);
  decoded.push({ url, angle, parts });
  if (broken.has(url)) return { id: 1, ok: false, error: "HTTP 500" };
  if (angle > 5) return { id: 1, ok: true, cut: null, cuts: [0.5, 1.3], complete: true };
  const cut: CutParts = { REF: { ...polarSweep(() => 40, -32, 94.5, 0.5, O), time: Number(/\d+/.exec(url)![0]) * 60_000 } };
  if (parts.includes("VEL") && !calm.has(url)) cut.VEL = polarSweep((az) => (az < 180 || !unfinished.has(url) ? 30 : null), -100, 100, 1, O);
  const more = open.has(url) && !!cut.VEL;
  if (more) open.set(url, (wind) => changed!.tell(wind == null ? { id: 1, ok: false, error: "No other folds", later: true } : { id: 1, ok: true, cut: { ...cut, REF: { ...polarSweep(() => 40, -32, 94.5, 0.5, O), time: cut.REF.time }, VEL: polarSweep(() => wind, -100, 100, 1, O) }, cuts: [0.5, 1.3], complete: true, later: true }));
  return { id: 1, ok: true, cut, cuts: [0.5, 1.3], complete: !unfinished.has(url), ...(more && { more }) };
});
vi.mock("../nexrad/client", () => ({ decodeParts, checkOf: (r: { more?: boolean; unchecked?: boolean }) => (r.more ? { windCheck: "running" } : r.unchecked ? { windCheck: "none" } : {}) }));

/** The layer worker, on this thread. */
const workers: LayerWorker[] = [];
let stuck = "";
class LayerWorker {
  onmessage: ((e: { data: LayerResponse }) => void) | null = null;
  onerror: ((e: object) => void) | null = null;
  got: LayerRequest[] = [];
  gone = false;
  private readonly engine = new LayerEngine();
  constructor() {
    workers.push(this);
    queueMicrotask(() => this.onmessage?.({ data: { id: 0, kind: "done" } }));
  }
  postMessage(req: LayerRequest) {
    this.got.push(req);
    if (stuck && "code" in req && req.code.includes(stuck)) return;
    const answer = this.engine.handle(req);
    queueMicrotask(() => !this.gone && this.onmessage?.({ data: answer }));
  }
  terminate() {
    this.gone = true;
  }
}

const volumes = (n: number, from = 1) => Array.from({ length: n }, (_, i) => ({ id: `v${from + i}`, time: (from + i) * 60_000, files: { url: `v${from + i}` } }));
const code = (where: string) => `layer "x"\n  color pink where ${where}\n`;
const RAIN = code("rain > 30 dBZ");

let client: typeof import("./client");
beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  vi.stubGlobal("Worker", LayerWorker);
  vi.stubGlobal("window", {});
  for (const x of [decoded, workers]) x.length = 0;
  broken.clear();
  unfinished.clear();
  calm.clear();
  open.clear();
  waits.clear();
  stuck = "";
  client = await import("./client");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const settle = () => vi.advanceTimersByTimeAsync(1);
const painted = () => workers.flatMap((w) => w.got.flatMap((r) => (r.kind === "paint" ? [r.scan] : [])));

describe("a layer on a map", () => {
  it("paints the loop, the newest scan first, and tells as it goes", async () => {
    const view = new client.LayerView();
    const seen: number[] = [];
    view.subscribe(() => seen.push(view.getState().frames.length));
    view.show({ code: RAIN, volumes: volumes(5), count: 4, angle: 0.5 });
    await settle();
    const s = view.getState();
    expect(s.frames.map((f) => [f.id, f.old, f.complete])).toEqual([["v2", false, true], ["v3", false, true], ["v4", false, true], ["v5", false, true]]);
    expect(s).toMatchObject({ mistakes: [], problem: null, waiting: 0, tilts: [0.5, 1.3], info: { name: "x" } });
    expect(painted()[0]).toBe("v5|0.5");
    expect(seen).toEqual([...seen].sort());
    // No scan before is needed, so it isn't loaded.
    expect(decoded.map((d) => d.url).sort()).toEqual(["v2", "v3", "v4", "v5"]);
  });

  it("tells what's under the cursor", async () => {
    const view = new client.LayerView();
    view.show({ code: code("from_radar < 20 km"), volumes: volumes(1), count: 1, angle: 0.5 });
    await settle();
    const { picture } = view.getState().frames[0]!;
    const { lat, lon } = picture.sweep;
    expect([client.layerAt(picture, lat + 0.1, lon), client.layerAt(picture, lat + 0.3, lon), client.layerAt(picture, lat + 5, lon)]).toEqual([{ rule: 0, sure: true }, null, null]);
    view.show({ code: code("rotation > 1"), volumes: volumes(1), count: 1, angle: 0.5 });
    await settle();
    expect(client.layerAt(view.getState().frames[0]!.picture, lat + 0.1, lon)).toBe("no-data");
  });

  it("paints again when the code changes, without decoding again", async () => {
    const view = new client.LayerView();
    view.show({ code: RAIN, volumes: volumes(3), count: 3, angle: 0.5, first: "v2" });
    await settle();
    const before = view.getState().frames;
    decoded.length = 0;
    workers[0]!.got.length = 0;
    view.show({ code: code("rain > 50 dBZ"), volumes: volumes(3), count: 3, angle: 0.5, first: "v1" });
    // The old pictures stay until the new ones are here, and each says which layer it's from.
    expect(view.getState().frames).toEqual(before);
    const mixed: string[][] = [];
    const stop = view.subscribe(() => mixed.push(view.getState().frames.map((f) => `${f.old} ${f.info.rules[0]!.text}`)));
    await settle();
    stop();
    expect(mixed.flat().filter((x) => x !== "true rain > 30 dBZ" && x !== "false rain > 50 dBZ")).toEqual([]);
    expect(mixed.some((m) => new Set(m).size === 2)).toBe(true);
    expect(view.getState().info!.rules[0]!.text).toBe("rain > 50 dBZ");
    expect(view.getState().frames.map((f) => [f.old, f.picture.gates[0]])).toEqual([[false, 0], [false, 0], [false, 0]]);
    expect(decoded).toEqual([]);
    // The one on screen isn't kept waiting: one was on its way already, it's next.
    expect(painted().indexOf("v1|0.5")).toBeLessThan(2);
    // Nothing changed: nothing happens.
    workers[0]!.got.length = 0;
    view.show({ code: code("rain > 50 dBZ"), volumes: volumes(3), count: 3, angle: 0.5, first: "v3" });
    await settle();
    expect(workers[0]!.got).toEqual([]);
  });

  it("keeps the last pictures while the code has mistakes", async () => {
    const view = new client.LayerView();
    view.show({ code: RAIN, volumes: volumes(2), count: 2, angle: 0.5 });
    await settle();
    view.show({ code: code("rain > "), volumes: volumes(2), count: 2, angle: 0.5 });
    await settle();
    expect(view.getState()).toMatchObject({ problem: null, info: { rules: [{ text: "rain > 30 dBZ" }] } });
    expect(view.getState().mistakes).toHaveLength(1);
    expect(view.getState().frames).toHaveLength(2);
    view.show({ code: RAIN, volumes: volumes(2), count: 2, angle: 0.5 });
    await settle();
    expect(view.getState().mistakes).toEqual([]);
  });

  it("loads what else the new code reads, and the scan before", async () => {
    const view = new client.LayerView();
    view.show({ code: RAIN, volumes: volumes(3), count: 2, angle: 0.5 });
    await settle();
    decoded.length = 0;
    view.show({ code: code("wind > 20 kt and rain - rain_before < 1 dBZ"), volumes: volumes(3), count: 2, angle: 0.5 });
    await settle();
    expect(decoded.map((d) => [d.url, d.parts]).sort()).toEqual([["v1", ["REF", "VEL"]], ["v2", ["REF", "VEL"]], ["v3", ["REF", "VEL"]]]);
    expect(view.getState().frames.map((f) => [f.picture.gates[0], f.picture.notes])).toEqual([[36 * 40, ["same-spot"]], [36 * 40, ["same-spot"]]]);
    // With the storm's motion, only then are they painted again.
    view.show({ code: code("wind > 20 kt and rain - rain_before < 1 dBZ"), volumes: volumes(3), count: 2, angle: 0.5, motion: { towardDeg: 90.4, speedKt: 20 } });
    await settle();
    expect(view.getState().frames.map((f) => f.picture.notes)).toEqual([[], []]);
  });

  it("follows a scan that's still coming in", async () => {
    const live = (n: number) => [...volumes(1), { id: "c2", time: 120_000, files: { urls: Array.from({ length: n }, (_, i) => `c2-${i}`) } }];
    unfinished.add("c2-1");
    const view = new client.LayerView();
    view.show({ code: RAIN, volumes: live(2), count: 2, angle: 0.5 });
    await settle();
    expect(view.getState().frames.map((f) => f.complete)).toEqual([true, false]);
    view.show({ code: RAIN, volumes: live(3), count: 2, angle: 0.5 });
    await settle();
    expect(view.getState().frames.map((f) => f.complete)).toEqual([true, true]);
    // It ran to its end: more of the volume doesn't change this tilt.
    decoded.length = 0;
    view.show({ code: RAIN, volumes: live(9), count: 2, angle: 0.5 });
    await settle();
    expect(decoded).toEqual([]);
  });

  it("asks again for the rest of a scan that couldn't be loaded", async () => {
    const live = (n: number) => [...volumes(1), { id: "c2", time: 120_000, files: { urls: Array.from({ length: n }, (_, i) => `c2-${i}`) } }];
    unfinished.add("c2-1");
    broken.add("c2-2");
    const view = new client.LayerView();
    const seen = () => view.getState().frames.map((f) => [f.id, f.complete, f.picture.notes]);
    view.show({ code: RAIN, volumes: live(2), count: 2, angle: 0.5 });
    await settle();
    view.show({ code: RAIN, volumes: live(3), count: 2, angle: 0.5 });
    await settle();
    // What was there stays. But not for a layer that needs more than was loaded.
    expect(seen()).toEqual([["v1", true, []], ["c2", false, []]]);
    const wind = new client.LayerView();
    wind.show({ code: code("wind > 20 kt"), volumes: live(3), count: 2, angle: 0.5 });
    await settle();
    expect(wind.getState()).toMatchObject({ failed: 1, frames: [{ id: "v1" }] });
    wind.close();
    broken.clear();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(seen()).toEqual([["v1", true, []], ["c2", true, []]]);
  });

  it("waits for the wind of a scan that's coming in", async () => {
    const live = (n: number) => [...volumes(1), { id: "c2", time: 120_000, files: { urls: Array.from({ length: n }, (_, i) => `c2-${i}`) } }];
    for (const c of ["c2-1", "c2-2"]) unfinished.add(c);
    calm.add("c2-1");
    const view = new client.LayerView();
    const show = async (n: number, where: string) => {
      view.show({ code: code(where), volumes: live(n), count: 2, angle: 0.5 });
      await settle();
      return view.getState().frames.map((f) => [f.id, f.complete, f.picture.notes]);
    };
    // No wind yet: the last whole picture stays the newest. A layer of rain alone needn't wait.
    expect(await show(2, "wind > 20 kt")).toEqual([["v1", true, []]]);
    expect(view.getState()).toMatchObject({ waiting: 0, failed: 0, problem: null });
    expect(await show(2, "rain > 30 dBZ")).toEqual([["v1", true, []], ["c2", false, []]]);
    // Half of it is here.
    expect(await show(3, "wind > 20 kt")).toEqual([["v1", true, []], ["c2", false, ["coming"]]]);
    // All of it.
    expect(await show(4, "wind > 20 kt")).toEqual([["v1", true, []], ["c2", true, []]]);
    // Only that scan is there: it's still on its way.
    const alone = new client.LayerView();
    alone.show({ code: code("wind > 20 kt"), volumes: [{ ...live(2)[1]!, id: "c3" }], count: 1, angle: 0.5 });
    await settle();
    expect(alone.getState()).toMatchObject({ frames: [], waiting: 1, problem: null });
  });

  it("paints a scan again when the weather service has other winds for it, and says that they're being checked", async () => {
    open.set("v2", null).set("v3", null);
    const FAST = code("wind > 40 kt");
    const [view, rain] = [new client.LayerView(), new client.LayerView()];
    view.show({ code: FAST, volumes: volumes(3), count: 3, angle: 0.5 });
    await settle();
    rain.show({ code: RAIN, volumes: volumes(3), count: 3, angle: 0.5 });
    await settle();
    const state = () => view.getState().frames.map((f) => [f.id, f.windCheck === "running", f.picture.gates[0]! > 0]);
    expect(state()).toEqual([["v1", false, false], ["v2", true, false], ["v3", true, false]]);
    // Only the newest is looked at.
    expect([...waits].sort()).toEqual(["v1", "v2"]);
    // One without wind has nothing to wait for.
    expect(rain.getState().frames.map((f) => f.windCheck)).toEqual([undefined, undefined, undefined]);
    const before = view.getState().frames.map((f) => f.picture);
    const paintedBefore = painted().length;
    open.get("v3")!(60);
    open.get("v2")!(null);
    await settle();
    expect(state()).toEqual([["v1", false, false], ["v2", false, false], ["v3", false, true]]);
    // Only that one is a new picture.
    expect(view.getState().frames.map((f, i) => f.picture === before[i])).toEqual([true, true, false]);
    expect(painted().slice(paintedBefore)).toEqual(["v3|0.5"]);
    expect(decoded).toHaveLength(3);
  });

  it("leaves a scan out that can't be loaded for new code, says so, and asks for it until it's here", async () => {
    const view = new client.LayerView();
    view.show({ code: RAIN, volumes: volumes(3), count: 3, angle: 0.5 });
    await settle();
    // The new code needs wind, which has to be loaded.
    broken.add("v3");
    view.show({ code: code("wind > 20 kt"), volumes: volumes(3), count: 3, angle: 0.5 });
    await settle();
    expect(view.getState().frames.map((f) => [f.id, f.old])).toEqual([["v1", false], ["v2", false]]);
    expect(view.getState()).toMatchObject({ failed: 1, problem: null });
    // The connection stays away for an hour.
    decoded.length = 0;
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(decoded.length).toBeGreaterThan(8);
    expect(decoded.length).toBeLessThan(20);
    broken.clear();
    await vi.advanceTimersByTimeAsync(300_000);
    expect(view.getState().frames.map((f) => [f.id, f.old])).toEqual([["v1", false], ["v2", false], ["v3", false]]);
    expect(view.getState()).toMatchObject({ failed: 0 });
    decoded.length = 0;
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(decoded).toEqual([]);
  });

  it("asks again as soon as the connection is back", async () => {
    const on = new Map<string, () => void>();
    vi.stubGlobal("addEventListener", (type: string, f: () => void) => on.set(type, f));
    vi.stubGlobal("removeEventListener", (type: string) => on.delete(type));
    const view = new client.LayerView();
    broken.add("v1");
    view.show({ code: RAIN, volumes: volumes(2), count: 2, angle: 0.5 });
    await settle();
    expect(view.getState()).toMatchObject({ failed: 1 });
    broken.clear();
    on.get("online")!();
    await settle();
    expect(view.getState()).toMatchObject({ failed: 0 });
    expect(view.getState().frames).toHaveLength(2);
    // Nothing is missing: nothing is asked.
    decoded.length = 0;
    on.get("online")!();
    await settle();
    expect(decoded).toEqual([]);
    view.close();
    expect(on.size).toBe(0);
  });

  it("asks again for the scan before the loop, and doesn't say there is none", async () => {
    const view = new client.LayerView();
    broken.add("v1");
    view.show({ code: code("rain - rain_before < 1 dBZ"), volumes: volumes(3), count: 2, angle: 0.5 });
    await settle();
    const seen = () => view.getState().frames.map((f) => [f.id, f.picture.untold, f.picture.notes]);
    expect(seen()).toEqual([["v2", 36 * 40, ["lost-before"]], ["v3", 0, ["same-spot"]]]);
    // The picture itself is there.
    expect(view.getState().failed).toBe(0);
    broken.clear();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(seen()).toEqual([["v2", 0, ["same-spot"]], ["v3", 0, ["same-spot"]]]);
  });

  it("says why there's nothing", async () => {
    const view = new client.LayerView();
    view.show({ code: RAIN, volumes: volumes(2), count: 2, angle: 9 });
    await settle();
    expect(view.getState()).toMatchObject({ problem: "no-tilt", tilts: [0.5, 1.3], frames: [] });
    broken.add("v1").add("v2");
    view.show({ code: RAIN, volumes: volumes(2), count: 2, angle: 1.3 });
    await settle();
    expect(view.getState()).toMatchObject({ problem: "no-scans" });
    // Tried again by itself.
    broken.clear();
    await vi.advanceTimersByTimeAsync(61_000);
    expect(view.getState()).toMatchObject({ problem: null, waiting: 0 });
    expect(view.getState().frames).toHaveLength(2);
  });

  it("goes on after a layer that takes too long", async () => {
    const view = new client.LayerView();
    const endless = `${code("f(rain) > 1")}fn f(x: dBZ) -> f64 {\n  var n = 1.0\n  while n > 0.0 { n = n * 0.5 + 1.0 }\n  return n\n}`;
    view.show({ code: endless, volumes: volumes(3), count: 3, angle: 0.5 });
    await settle();
    expect(view.getState()).toMatchObject({ problem: "slow", frames: [], waiting: 0 });
    // One was enough to know.
    expect(painted()).toHaveLength(1);
    view.show({ code: RAIN, volumes: volumes(3), count: 3, angle: 0.5 });
    await settle();
    expect(view.getState()).toMatchObject({ problem: null });
    expect(workers).toHaveLength(1);
  });

  it("replaces a worker that doesn't answer", async () => {
    stuck = "STUCK";
    const view = new client.LayerView();
    const other = new client.LayerView();
    view.show({ code: `${RAIN}# STUCK`, volumes: volumes(2), count: 2, angle: 0.5 });
    await vi.advanceTimersByTimeAsync(13_000);
    expect(workers[0]!.gone).toBe(true);
    expect(view.getState()).toMatchObject({ problem: "slow", waiting: 0 });
    other.show({ code: RAIN, volumes: volumes(2), count: 2, angle: 0.5 });
    await settle();
    expect(workers).toHaveLength(2);
    expect(other.getState().frames).toHaveLength(2);
  });

  it("doesn't try code again that a worker had to be stopped for", async () => {
    stuck = "STUCK";
    const bad = `${RAIN}# STUCK`;
    // A pane, the panel beside it and another pane all want to know what it says, and new scans keep coming.
    const [a, b] = [new client.LayerView(), new client.LayerView()];
    const read = client.readLayer(bad);
    a.show({ code: bad, volumes: volumes(2), count: 2, angle: 0.5 });
    b.show({ code: bad, volumes: volumes(2), count: 2, angle: 0.5 });
    await vi.advanceTimersByTimeAsync(13_000);
    expect(await read).toMatchObject({ info: null, stopped: "slow" });
    for (let i = 3; i < 9; i++) {
      a.show({ code: bad, volumes: volumes(2, i), count: 2, angle: 0.5 });
      await vi.advanceTimersByTimeAsync(20_000);
    }
    expect([a.getState().problem, b.getState().problem]).toEqual(["slow", "slow"]);
    expect(workers.flatMap((w) => w.got).filter((r) => "code" in r && r.code === bad)).toHaveLength(1);
    expect(workers).toHaveLength(1);
    // Other code still runs.
    a.show({ code: RAIN, volumes: volumes(2), count: 2, angle: 0.5 });
    await settle();
    expect(a.getState()).toMatchObject({ problem: null, frames: [{ id: "v1" }, { id: "v2" }] });
  });

  it("lets go of scans and the worker when nothing shows them", async () => {
    const [a, b] = [new client.LayerView(), new client.LayerView()];
    a.show({ code: RAIN, volumes: volumes(2), count: 2, angle: 0.5 });
    b.show({ code: RAIN, volumes: volumes(1), count: 1, angle: 0.5 });
    await settle();
    expect(decoded).toHaveLength(2);
    a.close();
    await settle();
    expect(a.getState().frames).toEqual([]);
    // Another layer in its place starts from the same scans.
    a.show({ code: code("rain > 40 dBZ"), volumes: volumes(2), count: 2, angle: 0.5 });
    await settle();
    expect([a.getState().frames.length, decoded.length]).toEqual([2, 2]);
    a.close();
    await vi.advanceTimersByTimeAsync(3000);
    expect(workers[0]!.got.at(-1)).toMatchObject({ kind: "drop", scans: ["v2|0.5"] });
    await vi.advanceTimersByTimeAsync(70_000);
    expect(workers[0]!.gone).toBe(false);
    b.close();
    await vi.advanceTimersByTimeAsync(70_000);
    expect(workers[0]!.gone).toBe(true);
  });

  it("isn't offered without WebAssembly", async () => {
    vi.stubGlobal("WebAssembly", undefined);
    expect(client.layersSupported()).toBe(false);
    const view = new client.LayerView();
    view.show({ code: RAIN, volumes: volumes(2), count: 2, angle: 0.5 });
    await settle();
    expect(view.getState()).toMatchObject({ problem: "unsupported", frames: [] });
    expect([workers, decoded, await client.readLayer(RAIN)]).toEqual([[], [], null]);
  });
  it("isn't offered where the page's rules forbid WebAssembly", () => {
    vi.stubGlobal("WebAssembly", { Module: class { constructor() { throw new Error("CSP"); } } });
    expect(client.layersSupported()).toBe(false);
  });
});
