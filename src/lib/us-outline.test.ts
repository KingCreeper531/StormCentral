import { beforeEach, describe, expect, it, vi } from "vitest";
import { US_OUTLINE } from "./us-outline-data";
import { insideOutline, unpack } from "./us-outline-exact";
import { knownIn48 } from "./us-outline";

it.each([
  ["Detroit", 42.332, -83.046], ["Buffalo", 42.886, -78.878], ["El Paso", 31.759, -106.487], ["San Ysidro", 32.552, -117.043], ["Laredo", 27.506, -99.507],
  ["Blaine, WA", 48.994, -122.747], ["Point Roberts", 48.985, -123.07], ["Northwest Angle", 49.35, -95.07], ["Eastport, ME", 44.906, -66.99], ["Key West", 24.555, -81.78],
  ["Miami Beach", 25.79, -80.13], ["Hatteras", 35.22, -75.69], ["Galveston", 29.3, -94.79], ["Nantucket", 41.283, -70.1], ["Avalon", 33.342, -118.327],
  // On beaches and narrow islands, and just off them: the outline misses some.
  ["Ocean City, MD", 38.336, -75.083], ["Fire Island, NY", 40.632, -73.2], ["Pensacola Beach", 30.33, -87.14], ["Whidbey Island", 48.04, -122.406], ["Nags Head", 35.957, -75.62], ["Biloxi", 30.39, -88.885],
  ["Chicago's lakefront", 41.89, -87.605], ["Destin", 30.383, -86.45], ["Tybee Island", 32, -80.846], ["Coronado", 32.68, -117.185], ["South Padre Island", 26.11, -97.16],
  ["Tangier Island", 37.826, -75.99], ["Grosse Pointe Shores", 42.445, -82.874], ["Calais, ME", 45.189, -67.279],
  ["Manhattan", 40.71, -74.006], ["San Francisco", 37.79, -122.39], ["Seattle", 47.61, -122.34], ["Boston", 42.36, -71.058], ["Washington, DC", 38.9, -77.04], ["Denver", 39.739, -104.99],
])("%s is in the 48 states", async (_, lat, lon) => expect(await knownIn48(lat, lon)).toBe(true));

it.each([
  ["Windsor", 42.314, -83.036], ["St. Stephen, NB", 45.194, -67.276], ["Niagara Falls, ON", 43.09, -79.085], ["Toronto", 43.68, -79.63], ["Montreal", 45.5, -73.57], ["Vancouver", 49.28, -123.12], ["White Rock, BC", 49.02, -122.8],
  ["Sault Ste. Marie, ON", 46.52, -84.335], ["Tijuana", 32.533, -117.02], ["Playas de Tijuana", 32.52, -117.123], ["Mexicali", 32.655, -115.47], ["Reynosa", 26.09, -98.28], ["Playa Bagdad", 25.93, -97.153], ["Campobello Island", 44.88, -66.95], ["Tsawwassen", 49.01, -123.08], ["Victoria", 48.43, -123.36], ["Sarnia", 42.97, -82.4], ["Fort Erie", 42.91, -78.92], ["Pelee Island", 41.77, -82.68], ["Wolfe Island, ON", 44.2, -76.4], ["Ciudad Juárez", 31.738, -106.485], ["Nuevo Laredo", 27.477, -99.516], ["Matamoros", 25.87, -97.504],
  ["Monterrey", 25.67, -100.31], ["Nassau", 25.05, -77.35], ["Freeport, Bahamas", 26.53, -78.7], ["Anchorage", 61.2, -149.9], ["Honolulu", 21.3, -157.86], ["San Juan, PR", 18.47, -66.1], ["the open sea", 36, -72], ["ten kilometres off Nags Head", 35.957, -75.5],
])("%s isn't", async (_, lat, lon) => expect(await knownIn48(lat, lon)).toBe(false));

describe("without the outline", () => {
  let fresh: typeof import("./us-outline");
  beforeEach(async () => {
    vi.resetModules();
    fresh = await import("./us-outline");
  });

  /** 210,000 places: along the outline, over the whole country and its neighbours, and on the edges of the grid's cells. */
  function* places(): Generator<[number, number]> {
    let seed = 7;
    const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
    const shore = US_OUTLINE.map(unpack).flatMap(({ x, y }) => x.map((lon, i): [number, number] => [y[i]!, lon]));
    for (let i = 0; i < 150_000; i++) {
      const [lat, lon] = shore[i % shore.length]!;
      const far = [0.004, 0.02, 0.06, 0.2][i % 4]!;
      yield [lat + random() * far, lon + random() * far];
    }
    for (let i = 0; i < 40_000; i++) yield [37 + random() * 14, -96 + random() * 32];
    for (let i = 0; i < 20_000; i++) {
      const [lat, lon] = shore[(i * 7) % shore.length]!;
      const edge = (v: number) => Math.round(v * fresh.PER_DEGREE) / fresh.PER_DEGREE + [0, 1e-9, -1e-9][i % 3]!;
      yield i % 2 ? [edge(lat), lon + random() * 0.1] : [lat + random() * 0.1, edge(lon)];
    }
  }

  it("says the same as the outline or that it doesn't know, never something else", () => {
    const wrong: [number, number][] = [];
    let [all, open] = [0, 0];
    for (const [lat, lon] of places()) {
      const said = fresh.in48(lat, lon);
      all++;
      if (said === null) open++;
      else if (said !== insideOutline(lat, lon)) wrong.push([lat, lon]);
    }
    expect(all).toBe(210_000);
    expect(wrong).toEqual([]);
    // Most of these are at a border or a shore on purpose; without any answers the test would prove nothing.
    expect(open / all).toBeLessThan(0.6);
  }, 60_000);

  it("knows most large cities, and all of the country's inside", () => {
    for (const [lat, lon] of [[40.71, -74.006], [34.05, -118.24], [41.88, -87.63], [25.77, -80.19], [42.36, -71.06], [47.61, -122.33], [29.76, -95.37], [35.22, -97.44], [39.74, -104.99]] as const) expect(fresh.in48(lat, lon)).toBe(true);
    for (const [lat, lon] of [[43.7, -79.4], [45.5, -73.57], [49.28, -123.12], [25.67, -100.31], [61.2, -149.9], [51.5, -0.12]] as const) expect(fresh.in48(lat, lon)).toBe(false);
  });

  it("gets the outline when a place needs it, and tells who asked", async () => {
    const tell = vi.fn();
    fresh.onOutline(tell);
    expect(fresh.in48(42.332, -83.046)).toBeNull();
    await vi.waitFor(() => expect(tell).toHaveBeenCalled());
    expect([fresh.in48(42.332, -83.046), fresh.in48(42.314, -83.036)]).toEqual([true, false]);
  });

  it("counts a place as in the states when the outline doesn't come", async () => {
    vi.useFakeTimers();
    vi.doMock("./us-outline-exact", () => {
      throw new Error("Failed to load chunk");
    });
    vi.resetModules();
    const { knownIn48: ask } = await import("./us-outline");
    const windsor = ask(42.314, -83.036);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await windsor).toBe(true);
    // Waited for once, not by everybody who asks after that.
    const began = Date.now();
    const detroit = ask(42.332, -83.046);
    await vi.advanceTimersByTimeAsync(0);
    expect([await detroit, Date.now() - began]).toEqual([true, 0]);
    vi.doUnmock("./us-outline-exact");
    vi.useRealTimers();
  });
});
