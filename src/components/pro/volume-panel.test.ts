import { onlineManager, QueryClient, QueryClientProvider, QueryObserver, type QueryObserverOptions } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SurfaceSet } from "@/lib/pro/isosurface";
import { surfaceBox } from "@/lib/pro/surface-look";
import { volumePoints } from "@/lib/pro/volume-points";
import type { RadarSite } from "@/lib/radar/site-utils";
import { madeUpVolume, spot } from "@/lib/stormy/kernels/volume.fixture";
import { DEFAULT_VOLUME3D, useProStore, type Volume3dSettings } from "@/store/pro-store";
import { VolumePanel } from "./volume-panel";

// The panel is rendered without a browser, and what it asks for is run the way the page would.

const made = vi.hoisted(() => ({ volumePointsOffThread: vi.fn(), buildSurfacesOffThread: vi.fn() }));
vi.mock("@/lib/pro/isosurface-client", () => made);
vi.mock("./pro-context", () => ({ usePro: () => ({ sync: {} }) }));

const until = Date.UTC(2019, 4, 17, 22);
const url = "https://example.com/KGLD20190517_215417_V06";
const point = spot(4, 4);
const sweeps = madeUpVolume(1);
const shell = { positions: new Float32Array(9), normals: new Float32Array(9), indices: new Uint32Array(3), top: 5 };
const shells: SurfaceSet = { box: surfaceBox(60), levels: [30, 50, 60], ref: [shell, shell, shell], vel: null, top50: 4, ms: 1 };

describe("the 3D view's panel", () => {
  let client: QueryClient;
  const stop: (() => void)[] = [];

  beforeEach(() => {
    // Each render here is a new panel, which would start a failed one over; the page's own panel stays.
    client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
    client.mount();
    client.setQueryData(["vol3d-list", "KGLD", until], [{ files: { url }, time: until, bytes: 9e6, done: true }]);
    client.setQueryData(["vol3d", url], { sweeps, complete: true });
    made.volumePointsOffThread.mockImplementation(async (ref, o) => volumePoints(ref.sweeps, o));
    made.buildSurfacesOffThread.mockResolvedValue(shells);
  });
  afterEach(() => {
    for (const s of stop.splice(0)) s();
    client.unmount();
    client.clear();
    onlineManager.setOnline(true);
    vi.resetAllMocks();
  });

  /** The panel with these settings (rendering it on the server reads the store's first state). */
  const page = (settings: Partial<Volume3dSettings>) => {
    Object.assign(useProStore.getInitialState(), { volume3d: { ...DEFAULT_VOLUME3D, levels: false, counties: false, ...settings } });
    const site = { icao: "KGLD", lat: 40.2, lon: -100.8 } as RadarSite;
    return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(VolumePanel, { point, site, until, onPoint: () => {} })));
  };
  /** Its words. */
  const panel = (settings: Partial<Volume3dSettings>) => page(settings).replace(/<[^>]*>/g, " ").replaceAll("&#x27;", "'");
  /** The newest thing the panel asked for by that name, asked for as it does once it's on the page. */
  const ask = (name: string) => {
    const query = client.getQueryCache().findAll({ queryKey: [name] }).at(-1)!;
    stop.push(new QueryObserver(client, query.options as QueryObserverOptions).subscribe(() => {}));
    return query;
  };

  it.each([
    ["points", "vol3d-points", { threshold: 20 }, { threshold: 60 }],
    ["surfaces", "vol3d-surfaces", { radiusKm: 60 }, { radiusKm: 30 }],
  ] as const)("follows the sliders without a signal (%s)", async (view, name, first, then) => {
    panel({ view, ...first });
    const before = ask(name);
    await vi.waitFor(() => expect(before.state.status).toBe("success"));
    expect(panel({ view, ...first })).toContain("Highest echo shown");

    onlineManager.setOnline(false);
    panel({ view, ...then });
    const after = ask(name);
    expect(after).not.toBe(before);
    await vi.waitFor(() => expect(after.state).toMatchObject({ status: "success", fetchStatus: "idle" }));
    expect(panel({ view, ...then })).toContain("Highest echo shown");
  });

  it.each([
    ["points", "vol3d-points", "volumePointsOffThread", "The points couldn't be made."],
    ["surfaces", "vol3d-surfaces", "buildSurfacesOffThread", "The surfaces couldn't be built."],
  ] as const)("says so when they can't be made, and tries again once the signal is back (%s)", async (view, name, job, words) => {
    onlineManager.setOnline(false);
    made[job].mockRejectedValueOnce(new Error("Failed to fetch dynamically imported module"));
    expect(panel({ view })).not.toContain(words);
    const query = ask(name);
    await vi.waitFor(() => expect(query.state.status).toBe("error"));
    expect(panel({ view })).toContain(words);

    onlineManager.setOnline(true);
    await vi.waitFor(() => expect(query.state.status).toBe("success"));
    expect(panel({ view })).not.toContain(words);
    expect(panel({ view })).toContain("Highest echo shown");
    // What's there already isn't made again.
    onlineManager.setOnline(false);
    onlineManager.setOnline(true);
    expect(query.state.fetchStatus).toBe("idle");
    expect(made[job]).toHaveBeenCalledTimes(2);
  });

  it("tells who can't see the picture how high the storm reaches", async () => {
    panel({ view: "surfaces" });
    const query = ask("vol3d-surfaces");
    await vi.waitFor(() => expect(query.state.status).toBe("success"));
    const html = page({ view: "surfaces" });
    expect(html).toMatch(/aria-label="3D radar reflectivity surfaces from KGLD[^"]*Highest echo shown: [\d,.]+\s(ft|kft|km)[^"]*Top of the 50 dBZ core: /);
    expect(html).toContain('aria-valuetext="30\u00a0dBZ"');
  });

  it("says it's loading until the points are there", async () => {
    expect(panel({ view: "points" })).toContain("Loading every tilt of the volume");
    const query = ask("vol3d-points");
    await vi.waitFor(() => expect(query.state.status).toBe("success"));
    expect(panel({ view: "points" })).not.toContain("Loading every tilt of the volume");
  });
});
