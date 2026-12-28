import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import { FlatCamera } from "@/lib/map/flat-camera";
import { DEFAULT_MAP_STYLE, START_PITCH } from "@/lib/map/style";
import { useAppStore } from "@/store/app-store";
import { useMapStyleStore } from "@/store/map-style-store";
import { MapView } from "../map/map-view";
import { mapBeforePage, useStandsIn } from "./map-basics";
import type { RadarData } from "./use-radar-data";

const asked = vi.hoisted(() => [] as { pitch?: number; zoom?: number }[]);
vi.mock("maplibre-gl", async (real) => ({
  ...(await real<object>()),
  setWorkerUrl: () => {},
  getVersion: () => "0",
  Map: class {
    constructor(options: { pitch?: number }) {
      asked.push(options);
      throw new Error("only asked");
    }
  },
}));
vi.mock("../map/basemap-style", () => ({ BasemapStyle: () => null, loadTerrain: () => {}, loadTilt: () => {} }));
vi.mock("@/hooks/use-resolved-theme", () => ({ useResolvedTheme: () => "dark" }));
vi.mock("@/lib/own-map/switch", async (real) => ({ ...(await real<object>()), ownMapOn: () => false }));
const code = vi.hoisted(() => ({ asked: 0, late: false }));
vi.mock("./radar-map-code", () => ({ radarMap: () => (code.asked++, code.late ? new Promise(() => {}) : Promise.resolve(() => null)) }));
vi.mock("@/hooks/use-drawn", () => ({ useDrawn: () => true }));
afterEach(() => void vi.unstubAllGlobals());

/** Whether the picture stands in for a map with this look at this zoom, and how the map itself opens. */
async function opens(look: { terrain3d: boolean; buildings3d: boolean }, zoom: number, start?: FlatCamera["state"]) {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const host = barePage();
  const make = document.createElement;
  document.createElement = ((name: string) => Object.assign(make(name) as object, { getContext: () => ({ getExtension: () => null }), replaceChildren: () => {} })) as never;
  useMapStyleStore.setState({ style: { ...DEFAULT_MAP_STYLE, ...look } });
  let picture: boolean | undefined;
  const Page = () => {
    picture = useStandsIn({ archived: false, radar: { satelliteMap: false } } as unknown as RadarData, zoom);
    return createElement(MapView, { center: { lat: 35.4, lon: -97.5 }, zoom, allow3d: true, controls: false, start });
  };
  asked.length = 0;
  const root = createRoot(host);
  await act(async () => root.render(createElement(Page)));
  await act(async () => root.unmount());
  expect(asked).toHaveLength(1);
  return { picture, pitch: asked[0]!.pitch ?? 0 };
}

it("has a flat picture before every map that opens flat, and before no other", async () => {
  const seen = new Set<string>();
  for (const terrain3d of [false, true])
    for (const buildings3d of [false, true])
      for (const zoom of [6, 7.5, 13.9, 14, 16]) {
        const { picture, pitch } = await opens({ terrain3d, buildings3d }, zoom);
        expect({ terrain3d, buildings3d, zoom, picture }).toEqual({ terrain3d, buildings3d, zoom, picture: pitch === 0 });
        seen.add(`${picture} ${pitch}`);
      }
  expect([...seen].sort()).toEqual([`false ${START_PITCH}`, "true 0"]);
  // Only buildings, seen from where a place opens: the picture, and with it the warnings' outlines at once.
  expect((await opens({ terrain3d: false, buildings3d: true }, 6)).picture).toBe(true);
});

it("opens flat where the picture stood, also if somebody zoomed that in to where buildings stand", async () => {
  const at = { center: [-97.5, 35.4] as [number, number], zoom: 14, padding: { top: 0, right: 0, bottom: 0, left: 0 } };
  expect(await opens({ terrain3d: false, buildings3d: true }, 6, () => at)).toEqual({ picture: true, pitch: 0 });
});

it("starts the map's code before the page where no picture shows a warning first, and only there", async () => {
  const satelliteMap = (on: boolean) => useAppStore.setState((s) => ({ radar: { ...s.radar, satelliteMap: on } }));
  const asks = async (look: object) => {
    useMapStyleStore.setState({ style: { ...DEFAULT_MAP_STYLE, ...look } });
    code.asked = 0;
    await mapBeforePage();
    return code.asked;
  };
  expect(await asks({})).toBe(0);
  expect(await asks({ buildings3d: true })).toBe(0);
  expect(await asks({ terrain3d: true })).toBe(1);
  satelliteMap(true);
  expect(await asks({})).toBe(1);
  // Its file may never come: the page does, with its warnings.
  vi.useFakeTimers();
  code.late = true;
  const page = asks({});
  await vi.advanceTimersByTimeAsync(8_000);
  expect(await page).toBe(1);
  vi.useRealTimers();
  satelliteMap(false);
});
