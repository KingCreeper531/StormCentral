import { afterEach, expect, it, vi } from "vitest";
import { isMexicanZone } from "../canada";
import { SOURCES } from "../world/sources";
import { alertsFeed, farFromUS } from "./alerts";
import { setUpstreamTransport } from "./upstream";

afterEach(() => setUpstreamTransport(null as never));
const at = (places: Record<string, [lat: number, lon: number]>) => Object.entries(places).map(([name, [lat, lon]]) => [name, farFromUS({ lat, lon })] as const);

it("the NWS isn't asked where it surely doesn't warn, so nobody waits for it on a day it says nothing", async () => {
  const asked = vi.fn(() => new Promise<never>(() => {}));
  setUpstreamTransport(asked as never);
  await expect(alertsFeed.load(new URLSearchParams("lat=52.52&lon=13.405"))).rejects.toMatchObject({ status: 400 });
  expect(asked).not.toHaveBeenCalled();
  // One in the US is asked for as before.
  void Promise.resolve(alertsFeed.load(new URLSearchParams("lat=35.22&lon=-97.44"))).catch(() => {});
  await vi.waitFor(() => expect(asked).toHaveBeenCalled());
});

it("never of a place it warns for, or may: as it answered for these on December 29, 2026", () => {
  const ours = {
    norman: [35.2, -97.4], miami: [25.76, -80.19], eastport: [44.9, -67], detroit: [42.33, -83.05], brownsville: [25.9, -97.5], "san diego": [32.5, -117.1], anchorage: [61.2, -149.9], barrow: [71.3, -156.8], attu: [52.9, 172.9], adak: [51.9, -176.6],
    honolulu: [21.3, -157.86], "south of hawaii": [16.9, -159], midway: [28.2, -177.4], "pago pago": [-14.3, -170.7], guam: [13.4, 144.8], saipan: [15.2, 145.7], palau: [7.4, 134.5], yap: [9.5, 138.1], pohnpei: [6.9, 158.2], majuro: [7.1, 171.2], wake: [19.3, 166.6],
    "san juan": [18.4, -66.1], "st croix": [17.7, -64.8], "the Atlantic": [30, -59], "the Caribbean": [15, -75], "off Guadeloupe": [16, -61.5], "off Ecuador": [0, -85], "off Costa Rica": [9.5, -86],
  } as const;
  for (const [name, far] of at(ours as never)) expect([name, far]).toEqual([name, false]);
  // Nor of its neighbours: a warning of its can reach over the border.
  for (const [name, far] of at({ toronto: [43.7, -79.4], vancouver: [49.3, -123.1], yellowknife: [62.5, -114.4], tijuana: [32.51, -117.04], "mexico city": [19.4, -99.1], havana: [23.1, -82.4], nassau: [25, -77.3] })) expect([name, far]).toEqual([name, false]);
});

it("wherever we have a country's warnings, the place or its time zone tells at once that it's abroad", () => {
  const capitals: Record<string, [lat: number, lon: number]> = {
    de: [52.52, 13.4], no: [69.65, 18.96], cl: [-18.5, -70.3], dz: [36.7, 3], nz: [-36.8, 174.8], fi: [60.2, 24.9], is: [64.1, -21.9], jp: [43.3, 145.6], bw: [-24.6, 25.9], hk: [22.3, 114.2], ie: [53.35, -6.26], my: [3.1, 101.7],
  };
  for (const s of SOURCES.filter((x) => x.compared)) {
    const [lat, lon] = capitals[s.id] ?? [0, -80];
    // The last two as in hooks/use-opening (`abroad`).
    expect([s.id, farFromUS({ lat, lon }) || isMexicanZone(s.zone) || ["ec", "cr"].includes(s.id)]).toEqual([s.id, true]);
  }
});
