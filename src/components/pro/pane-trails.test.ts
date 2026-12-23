import { act, createElement, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DecodeRequest } from "@/lib/pro/nexrad/protocol";
import { polarSweep } from "@/lib/pro/nexrad/test-sweeps";
import { createProSync } from "@/lib/pro/sync";
import type { RadarFrame } from "@/lib/radar/frames";
import type { PaneConfig } from "@/store/pro-store";
import { Pane } from "./pane";
import { ProProvider, type ProContext } from "./pro-context";

// A whole panel with its loader and the client of the decode workers. Only the map and its layers are left out, and the
// workers' answers come from here.

const { seen, nothing } = vi.hoisted(() => ({ seen: { frames: [] as RadarFrame[], volumes: [] as { time: number; files: { url: string } }[] }, nothing: () => null }));
vi.mock("@/hooks/use-volume-list", () => ({ useVolumeList: () => ({ volumes: seen.volumes, isLoading: false, isError: false, isSuccess: true, stopped: false }) }));
vi.mock("../map/map-view", async (real) => ({ ...(await real<object>()), MapView: ({ children }: { children: ReactNode }) => children }));
vi.mock("../map/layers/gis-layers", () => ({ GisLayers: nothing }));
vi.mock("../map/layers/user-marker", () => ({ UserMarker: nothing }));
vi.mock("./pane-header", () => ({ PaneHeader: nothing }));
vi.mock("./pane-layers", () => ({
  CameraSync: nothing,
  CursorSync: nothing,
  ToolClicks: nothing,
  ToolOverlay: nothing,
  ProFrames: ({ frames }: { frames: RadarFrame[] }) => {
    seen.frames = frames;
    return null;
  },
}));

/** As much of a page as React needs to put plain elements on it. */
function page() {
  const events = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  const document = { ...events, nodeType: 9, activeElement: null, createElement: element, createTextNode: element };
  function element(name: string): unknown {
    const add = <T>(child: T) => child;
    return { ...events, nodeType: 1, nodeName: name, tagName: name, namespaceURI: "http://www.w3.org/1999/xhtml", ownerDocument: document, firstChild: null, textContent: "", style: {}, setAttribute() {}, removeAttribute() {}, appendChild: add, insertBefore: add, removeChild: add };
  }
  vi.stubGlobal("window", { ...events, document, HTMLIFrameElement: class {} });
  vi.stubGlobal("document", document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  return element("DIV") as Element;
}

/** Scans are read at once; trails wait in `asked` until they're `made`. */
let asked: { scans: string; made: () => void }[];
class ByHand {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  postMessage(req: DecodeRequest) {
    const { id } = req;
    const answer = (data: object) => this.onmessage?.({ data: { id, ok: true, ...data } });
    if (req.kind === "l2") {
      const sweep = { ...polarSweep(() => 30, -30, 90, 0.5, { radials: 4, gates: 4, elevation: req.angle }), time: Number(req.url) };
      queueMicrotask(() => answer({ sweep, colors: new Uint8Array(1024), cuts: [0.5, 1.8], complete: true }));
    } else if (req.kind === "trail") asked.push({ scans: `${req.sweeps.length} of ${req.sweeps[0]!.elevation}`, made: () => answer({ sweeps: req.sweeps, colors: req.sweeps.map(() => new Uint8Array(1024)) }) });
  }
  terminate() {}
}

let root: Root;
beforeEach(async () => {
  asked = [];
  seen.volumes = [1, 2, 3, 4].map((time) => ({ time, files: { url: String(time) } }));
  vi.stubGlobal("Worker", ByHand);
  const at = page();
  const { createRoot } = await import("react-dom/client");
  root = createRoot(at);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

const context = { sync: createProSync(), probes: new Map(), tools: {}, followed: false } as unknown as ProContext;
const home = { lat: 39.4, lon: -101.7 };
const show = (config: Partial<PaneConfig>, frameCount = 3) => {
  const pane = { id: "p1", product: "vol-ref", site: "KGLD", tilt: "N0", elev: 0.5, opacity: 1, warnings: false, cells: false, satelliteMap: false, rings: false, trail: true, ...config };
  const props = { config: pane, n: 1, site: "KGLD", frameCount, basis: true, tool: "pan", alerts: [], selectedAlert: null, cells: [], shapes: {}, home, compact: false, caps: {}, layer: null, srv: null, onBasisFeed: nothing, onBasisStatus: nothing };
  return act(async () => root.render(createElement(ProProvider, { value: context }, createElement(Pane, props as unknown as Parameters<typeof Pane>[0]))));
};
/** The trails that are asked for by now. The scans are copied for the worker in several turns of the page. */
async function waiting() {
  await act(async () => {
    for (let turn = 0; turn < 20; turn++) await new Promise((r) => setImmediate(r));
  });
  return asked.map((a) => a.scans);
}
/** Makes trails until no more are asked for, and says which those were. */
async function makeAll() {
  const made: string[] = [];
  while ((await waiting()).length) {
    const next = asked.shift()!;
    made.push(next.scans);
    await act(async () => next.made());
  }
  return made;
}
/** What the map draws: how many scans, of which tilt, as a trail or plain. */
const drawn = () => `${seen.frames.every((f) => f.id.endsWith("#max")) ? "trail" : "plain"}, ${seen.frames.length} of ${seen.frames[0]!.sweep!.sweep.elevation}`;

it("never asks for a trail of the scans the panel is leaving, and shows one that's kept without a wait", async () => {
  // While the loop fills, a trail of what's there comes first.
  await show({ elev: 0.5 });
  expect((await makeAll()).at(-1)).toBe("3 of 0.5");
  expect(drawn()).toBe("trail, 3 of 0.5");

  await show({ elev: 1.8 });
  const higher = await makeAll();
  expect(higher.filter((scans) => scans.endsWith(" 0.5"))).toEqual([]);
  expect(drawn()).toBe("trail, 3 of 1.8");

  // Back again: it's there already, and nothing is asked for.
  await show({ elev: 0.5 });
  expect(drawn()).toBe("trail, 3 of 0.5");
  expect(await waiting()).toEqual([]);

  await show({ product: "vol-vel" });
  await makeAll();
  await show({ product: "vol-ref" });
  expect(drawn()).toBe("trail, 3 of 0.5");
  expect(await waiting()).toEqual([]);
});

it("shows a trail that's kept while another one of the same tilt is still being made", async () => {
  for (const count of [4, 3]) {
    await show({ elev: 0.9 }, count);
    await makeAll();
  }
  await show({ elev: 0.9 }, 2);
  expect(await waiting()).toEqual(["2 of 0.9"]);
  expect(drawn()).toBe("plain, 2 of 0.9");
  await show({ elev: 0.9 }, 4);
  expect(drawn()).toBe("trail, 4 of 0.9");
});
