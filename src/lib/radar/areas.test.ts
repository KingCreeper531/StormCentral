import { describe, expect, it } from "vitest";
import { areaAt, areaForLoop, areasInView, canadaInView, farFromRadar, lower48InView, type View, seenWell } from "./areas";

/** A map of so many degrees around a point. */
const around = (lat: number, lon: number, dLat: number, dLon: number): View => [lon - dLon, lat - dLat, lon + dLon, lat + dLat];

describe("the mosaic for a map", () => {
  it("is each area's own", () => {
    expect(areasInView(around(35.2, -97.4, 4, 3))).toEqual(["conus"]);
    expect(areasInView(around(61.2, -149.9, 4, 3))).toEqual(["alaska"]);
    expect(areasInView(around(21.3, -157.9, 4, 3))).toEqual(["hawaii"]);
    expect(areasInView(around(18.3, -64.9, 4, 3))).toEqual(["carib"]);
    expect(areasInView(around(15.2, 145.7, 4, 3))).toEqual(["guam"]);
  });

  it("asks for nothing more over the lower 48, also in its corners", () => {
    for (const [lat, lon] of [[47.6, -122.3], [25.8, -80.2], [24.6, -81.8], [44.8, -68.8], [32.7, -117.2], [25.9, -97.5]] as const) expect(areasInView(around(lat, lon, 3.5, 7))).toEqual(["conus"]);
  });

  it("shows both where two are on the map, and stays with the one it has", () => {
    const view = around(53, -129, 7, 10);
    expect([...areasInView(view)].sort()).toEqual(["alaska", "conus"]);
    expect(areaForLoop("conus", areasInView(view))).toBe("conus");
    expect(areaForLoop("alaska", areasInView(view))).toBe("alaska");
    expect(areaForLoop("conus", ["alaska"])).toBe("alaska");
    expect(areaForLoop("alaska", [])).toBeNull();
  });

  it("knows that the lower 48's mosaic sees Canada up to 55° north", () => {
    const cities = { Vancouver: [49.2, -123.1], Edmonton: [53.5, -113.5], Saskatoon: [52.1, -106.7], Timmins: [48.5, -81.3], Quebec: [46.8, -71.2], Halifax: [44.6, -63.6] } as const;
    for (const [lat, lon] of Object.values(cities)) {
      expect(areaAt({ lat, lon })).toBe("conus");
      expect(areasInView(around(lat, lon, 1, 1))).toContain("conus");
    }
    // Yellowknife, Churchill, St. John's: beyond it.
    for (const [lat, lon] of [[62.5, -114.4], [58.8, -94.2], [47.6, -52.7]] as const) expect(areaAt({ lat, lon })).toBeNull();
  });

  it("doesn't count a place as seen where the beam is over the rain", () => {
    // Santo Domingo is 405 km from San Juan's radar, Nassau 314 km from Miami's, Monterrey 291 km from Brownsville's.
    expect(areaAt({ lat: 18.47, lon: -69.9 })).toBeNull();
    expect(areaAt({ lat: 25.05, lon: -77.35 })).toBe("conus");
    expect(seenWell({ lat: 25.05, lon: -77.35 })).toBe(false);
    expect(seenWell({ lat: 25.67, lon: -100.31 })).toBe(true);
    for (const [lat, lon] of [[15.19, 145.75], [17.73, -64.73], [58.3, -134.4], [53.55, -113.49], [48.15, -103.6], [44.65, -63.6], [43.65, -79.4]] as const) expect([lat, seenWell({ lat, lon })]).toEqual([lat, true]);
    // In Alaska 200 km is the end of it: Kodiak is 250 km from King Salmon's. Monterrey, as far away, has taller storms.
    const kodiak = { lat: 57.79, lon: -152.41 };
    expect([areaAt(kodiak), seenWell(kodiak), farFromRadar(kodiak)]).toEqual(["alaska", false, true]);
    expect([seenWell({ lat: 61.2, lon: -149.9 }), seenWell({ lat: 60.79, lon: -161.8 })]).toEqual([true, true]);
    // The map still shows what there is.
    expect(areasInView(around(18.47, -69.9, 3, 4))).toContain("carib");
  });

  it("credits Canada's radars where they are on the map, and only there", () => {
    expect(canadaInView(around(53.5, -113.5, 1, 1))).toBe(true);
    expect(canadaInView(around(45.4, -75.7, 1, 1))).toBe(true);
    expect(canadaInView(around(35.2, -97.4, 4, 6))).toBe(false);
    expect(canadaInView(around(61.2, -149.9, 4, 6))).toBe(false);
  });

  it("knows where the model and the archive end, which have no Canadian radar", () => {
    expect(lower48InView(around(53.5, -113.5, 1, 1))).toBe(false);
    expect(lower48InView(around(43.7, -79.4, 1, 1))).toBe(true);
    expect(lower48InView(around(61.2, -149.9, 1, 1))).toBe(false);
  });

  it("counts past the date line either way", () => {
    expect(areasInView([-190, 52, -160, 66])).toEqual(["alaska"]);
    expect(areasInView([170, 52, 200, 66])).toEqual(["alaska"]);
    expect(areasInView([-219, 11, -211, 17])).toEqual(["guam"]);
    expect(areasInView([505, 11, 509, 17])).toEqual(["guam"]);
  });

  it("is none where no radar sees, though a picture may cover it", () => {
    for (const p of [{ lat: 27.7, lon: 85.3 }, { lat: 51.9, lon: -176.6 }, { lat: 32.3, lon: -64.8 }, { lat: 17.9, lon: -76.8 }, { lat: 52.5, lon: 13.4 }]) {
      expect(areaAt(p)).toBeNull();
      expect(areasInView(around(p.lat, p.lon, 1, 1))).toEqual([]);
    }
    expect(areaAt({ lat: 61.2, lon: -149.9 })).toBe("alaska");
    expect(areaAt({ lat: 57.1, lon: -170.3 }, 230)).toBeNull();
  });
});
