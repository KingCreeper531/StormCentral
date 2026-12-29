import { beforeEach, expect, it, vi } from "vitest";
import type { RadarFrame } from "./frames";
import { RadarLayerManager, type RadarMap } from "./layer-manager";

const seen = vi.hoisted(() => ({ watched: [] as (() => { id: string; shown: boolean }[] | null)[], emptied: [] as unknown[] }));
vi.mock("./near-tiles", () => ({ watchFar: (_: unknown, frames: () => null) => void seen.watched.push(frames) }));
vi.mock("./empty-tiles", () => ({ leaveEmpty: (source: unknown) => void seen.emptied.push(source) }));
beforeEach(() => {
  seen.watched = [];
  seen.emptied = [];
});

it("watches a loop once, by the names its frames have on the map, until the loop goes", async () => {
  const sources = new Map<string, unknown>();
  const nothing = () => undefined;
  const map = { addSource: (id: string, s: unknown) => sources.set(id, s), removeSource: (id: string) => sources.delete(id), getSource: (id: string) => sources.get(id), addLayer: nothing, removeLayer: nothing, getLayer: nothing, setPaintProperty: nothing, isSourceLoaded: () => true, on: nothing, off: nothing } as unknown as RadarMap;
  const loop = new RadarLayerManager(map, { schedule: (f) => f() });
  loop.sync([1, 2, 3].map((time) => ({ id: `scan-${time}`, time, tileUrl: `https://x/${time}/{z}/{x}/{y}.png`, maxzoom: 10 }) as RadarFrame));
  loop.show(2);
  await vi.waitFor(() => expect(seen.emptied).toHaveLength(3));
  expect(seen.watched).toHaveLength(1);
  const frames = seen.watched[0]!()!;
  expect(frames.map((f) => f.id)).toEqual([...sources.keys()].sort());
  expect(frames.filter((f) => f.shown).map((f) => f.id)).toEqual(["radar-src-scan-3"]);
  loop.destroy();
  expect(seen.watched[0]!()).toBeNull();
});
