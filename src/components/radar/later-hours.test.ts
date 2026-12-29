import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import type { RadarLoopOptions } from "@/hooks/use-radar-loop";
import { useLayersFaint, useLayersShown, type Strength } from "../map/layers/use-layers-shown";
import { LoopProvider, useLater } from "./loop-context";

const FRAMES = [{ time: 1 }, { time: 2 }, { time: 3, forecast: true, nowcast: true }, { time: 4, forecast: true }];
const world = vi.hoisted(() => ({ index: 0, frames: [] as object[], did: [] as string[] }));
vi.mock("@/hooks/use-radar-loop", () => ({ useRadarLoop: () => ({ drawn: { frames: world.frames, index: world.index } }) }));
vi.mock("../map/map-context", () => {
  const map = { getLayer: (id: string) => id !== "gone", setLayoutProperty: (id: string, _: string, v: string) => world.did.push(`${id} ${v}`), setPaintProperty: (id: string, _: string, v: number) => world.did.push(`${id} ${v}`) };
  return { mapAlive: () => true, useMapContext: () => ({ map }) };
});

let root: Root;
beforeEach(() => {
  root = createRoot(barePage());
  Object.assign(world, { index: 0, frames: FRAMES, did: [] });
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

const Provider = ({ children }: { children?: React.ReactNode }) => LoopProvider({ options: {} as RadarLoopOptions, children });

it("puts away what is said of now while an hour that's still to come is on the map, ours or the model's, and only then", async () => {
  const Paths = () => (useLayersShown(["path-line", "gone"], !useLater()), null);
  const at = async (index: number) => {
    Object.assign(world, { index, did: [] });
    await act(async () => root.render(createElement(Provider, null, createElement(Paths))));
    return world.did;
  };
  expect(await at(0)).toEqual(["path-line visible"]);
  // From scan to scan nothing is touched.
  expect(await at(1)).toEqual([]);
  expect(await at(2)).toEqual(["path-line none"]);
  expect(await at(3)).toEqual([]);
  expect(await at(0)).toEqual(["path-line visible"]);
});

it("draws the rotations and the storms' dots faint there, never away", async () => {
  const signs: readonly Strength[] = [["tvs-mark", "icon-opacity", 1], ["gone", "icon-opacity", 1]];
  const Signs = () => (useLayersFaint(signs, useLater()), null);
  const at = async (index: number) => {
    Object.assign(world, { index, did: [] });
    await act(async () => root.render(createElement(Provider, null, createElement(Signs))));
    return world.did;
  };
  expect([await at(1), await at(2), await at(3), await at(0)]).toEqual([["tvs-mark 1"], ["tvs-mark 0.4"], [], ["tvs-mark 1"]]);
});
