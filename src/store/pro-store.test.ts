import { expect, it, vi } from "vitest";
import { DEFAULT_COMPARE } from "@/lib/weather/meteogram";

const kept = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });

const { DEFAULT_VOLUME3D, useProStore } = await import("./pro-store");

it("never saves that the wind from two radars is on: it loads tens of megabytes", async () => {
  useProStore.setState({ volume3d: { ...DEFAULT_VOLUME3D, wind: true, windKm: 5 } });
  expect(JSON.parse(kept.get("stormcentral:pro")!).state.volume3d).toMatchObject({ wind: false, windKm: 5 });

  // One that was synced from somewhere else could still say so.
  kept.set("stormcentral:pro", JSON.stringify({ state: { volume3d: { wind: true, windKm: 6, windMs: 12 } }, version: 1 }));
  await useProStore.persist.rehydrate();
  expect(useProStore.getState().volume3d).toMatchObject({ wind: false, windKm: 6, windMs: 12, windRelative: true });

  // Slower than anything that can be told from noise.
  kept.set("stormcentral:pro", JSON.stringify({ state: { volume3d: { windMs: 3 } }, version: 1 }));
  await useProStore.persist.rehydrate();
  expect(useProStore.getState().volume3d.windMs).toBe(8);
});

it("leaves a comparison's model out that no longer exists, and never opens with an empty chart for it", async () => {
  const open = async (meteogramModels: string[]) => {
    useProStore.setState({ meteogramModels: DEFAULT_COMPARE });
    kept.set("stormcentral:pro", JSON.stringify({ state: { meteogramModels }, version: 1 }));
    await useProStore.persist.rehydrate();
    return useProStore.getState().meteogramModels;
  };
  // NOAA ended the NAM in November 2026.
  expect(await open(["ncep_nam_conus", "gfs_seamless"])).toEqual(["gfs_seamless"]);
  expect(await open(["ncep_nam_conus"])).toEqual(DEFAULT_COMPARE);
  expect(await open([])).toEqual([]);
  // The European model under its older name is the same one, sharper; NOAA's AI model left the list.
  expect(await open(["ecmwf_ifs025", "ncep_aigfs025"])).toEqual(["ecmwf_ifs"]);
});
