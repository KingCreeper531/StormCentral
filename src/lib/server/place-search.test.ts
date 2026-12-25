import { readFileSync } from "node:fs";
import path from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as names } from "@/app/api/places/names/route";
import { GET as places } from "@/app/api/places/route";
import { haversineKm } from "../geo";
import { FLIGHTS } from "../place-search/flights";
import { KIND } from "../place-search/format";
import { offShoreKm } from "../place-search/naming";
import { placeSearch } from "../place-search/search";
import { squareOf } from "../place-search/squares";
import { placesUnavailable } from "./place-errors";
import { findPlaces, outlinesOf, ownPlaceName, placeData, readInQuiet } from "./place-search";

const NORMAN = { lat: 35.22, lon: -97.44 };
const first = async (q: string, near: typeof NORMAN | null = null) => {
  const [p] = await findPlaces(q, near);
  return p ? `${p.name}, ${p.region || p.country}` : null;
};

describe("our own place search", () => {
  it.each([
    ["Norman OK", "Norman, Oklahoma"],
    ["norman, oklahoma", "Norman, Oklahoma"],
    ["norman oklahoma usa", "Norman, Oklahoma"],
    ["Paris", "Paris, Île-de-France"],
    ["Paris TX", "Paris, Texas"],
    ["St Louis", "St. Louis, Missouri"],
    ["Saint Louis", "St. Louis, Missouri"],
    ["ft worth", "Fort Worth, Texas"],
    ["oklahma city", "Oklahoma City, Oklahoma"],
    ["Philidelphia", "Philadelphia, Pennsylvania"],
    ["Franklin OH", "Franklin, Warren County, Ohio"],
    ["Franklin TX", "Franklin, Robertson County, Texas"],
    ["Lake Michigan", "Lake Michigan, Michigan"],
    ["West Virginia", "West Virginia, United States"],
    ["Canton", "Canton, Michigan"],
    ["Barrow Alaska", "Utqiaġvik, Alaska"],
    ["LAX", "Los Angeles International Airport, California"],
    // Airports are called what they are called today, and found by what they were called.
    ["McCarran airport", "Harry Reid International Airport, Nevada"],
    ["McCarran International Airport", "Harry Reid International Airport, Nevada"],
    ["Harry Reid", "Harry Reid International Airport, Nevada"],
    ["Bob Hope airport", "Hollywood Burbank Airport, California"],
    ["Silver City airport NM", "Grant County Airport, New Mexico"],
    ["San Francisco airport", "San Francisco International Airport, California"],
    ["Atlanta Airport", "Hartsfield-Jackson Atlanta International Airport, Georgia"],
    ["Heathrow Airport", "London Heathrow Airport, England"],
    ["Springfield airport MO", "Springfield-Branson National Airport, Missouri"],
    ["Springfield airport IL", "Abraham Lincoln Capital Airport, Illinois"],
    ["Portland airport ME", "Portland International Jetport, Maine"],
    ["Portland, ME airport", "Portland International Jetport, Maine"],
    ["Portland airport Oregon", "Portland International Airport, Oregon"],
    ["St George airport UT", "Saint George Municipal Airport, Utah"],
    ["Cincinnati airport OH", "Cincinnati/Northern Kentucky International Airport, Kentucky"],
    ["Jackson airport WY", "Jackson Hole Airport, Wyoming"],
    // Where people fly from, and of several the one with the most passengers.
    ["Oklahoma City airport", "OKC Will Rogers International Airport, Oklahoma"],
    ["Columbus airport", "John Glenn Columbus International Airport, Ohio"],
    ["Detroit airport", "Detroit Metropolitan Wayne County Airport, Michigan"],
    ["Baltimore airport", "Baltimore/Washington International Thurgood Marshall Airport, Maryland"],
    ["Tampa airport", "Tampa International Airport, Florida"],
    ["Wichita airport", "Wichita Dwight D. Eisenhower National Airport, Kansas"],
    ["Newark airport", "Newark Liberty International Airport, New Jersey"],
    ["Oakland airport CA", "Oakland San Francisco Bay Airport, California"],
    ["Long Beach airport", "Long Beach Airport, California"],
    // A town nobody flies from has its own field first, by its name or in the town; one that has flights doesn't.
    ["Norman airport", "University of Oklahoma Westheimer Airport, Oklahoma"],
    ["Norman airport OK", "University of Oklahoma Westheimer Airport, Oklahoma"],
    ["Enterprise airport AL", "Enterprise Municipal Airport, Alabama"],
    ["Petaluma airport CA", "Petaluma Municipal Airport, California"],
    ["Omaha airport", "Eppley Airfield, Nebraska"],
    ["Honolulu airport", "Daniel K. Inouye International Airport, Hawaii"],
    ["Virginia Beach airport", "Norfolk International Airport, Virginia"],
    ["Aurora airport CO", "Denver International Airport, Colorado"],
    ["Laredo airport", "Laredo International Airport, Texas"],
    ["Rickenbacker airport", "Rickenbacker International Airport, Ohio"],
    ["Westheimer airport", "University of Oklahoma Westheimer Airport, Oklahoma"],
    ["OUN", "University of Oklahoma Westheimer Airport, Oklahoma"],
    ["Grand Canyon", "Grand Canyon National Park, Arizona"],
    ["NYC", "New York, New York"],
    ["Nueva York", "New York, New York"],
    ["Tuscon", "Tucson, Arizona"],
    ["Chatanooga", "Chattanooga, Tennessee"],
    ["springfi il", "Springfield, Illinois"],
    ["Cañon City", "Cañon City, Colorado"],
    ["canon city", "Cañon City, Colorado"],
    ["Cleveland County OK", "Cleveland County, Oklahoma"],
    ["Lake Texoma", "Lake Texoma, Texas"],
    ["München", "Munich, Bavaria"],
    ["73069", "Norman, Oklahoma"],
    ["73069-1234", "Norman, Oklahoma"],
    ["Condado de Cleveland", "Cleveland County, Oklahoma"],
    ["Aeropuerto de Miami", "Miami International Airport, Florida"],
    ["Condado de Cleveland OK", "Cleveland County, Oklahoma"],
    // Not a county, nor "East Los Angeles" for the "East" near Orange.
    ["La Crosse", "La Crosse, Wisconsin"],
    ["Los Angeles", "Los Angeles, California"],
    ["East Orange", "East Orange, New Jersey"],
    ["Little Ro", "Little Rock, Arkansas"],
    ["Cabo Rojo Puerto Rico", "Cabo Rojo, Puerto Rico"],
    ["Las Piedras Puerto Rico", "Las Piedras, Puerto Rico"],
  ])("finds %s", async (typed, name) => {
    expect(await first(typed)).toBe(name);
  });

  it("means our own town of a name when somebody here asks, and says the county of both when a state has two", async () => {
    expect(await first("St. Petersburg", NORMAN)).toBe("St. Petersburg, Florida");
    expect(await first("Paris", NORMAN)).toBe("Paris, Île-de-France");
    const two = (await findPlaces("Mesquite TX", NORMAN)).filter((p) => p.name === "Mesquite").map((p) => p.region);
    expect(two[0]).toBe("Dallas County, Texas");
    expect(two[1]).toMatch(/ County, Texas$/);
  });

  it("hides no town behind another of its name", async () => {
    const all = async (q: string) => (await findPlaces(q, null)).map((p) => ({ ...p, at: (lat: number, lon: number) => haversineKm(p, { lat, lon }) < 3 }));
    // The Census town first, though the USGS has a LeChee 200 km away, in the same county.
    const [lechee, other] = await all("LeChee AZ");
    expect(lechee!.at(36.861, -111.43)).toBe(true);
    expect([lechee!.beside, other?.region]).toEqual(["Page", "Coconino County, Arizona"]);
    for (const [q, lat, lon] of [["Laguna Seca TX", 26.279, -97.926], ["Morton PA", 39.91, -75.324], ["Holy Cross IA", 42.601, -90.996], ["Wallkill NY", 41.606, -74.184], ["Raritan NJ", 40.57, -74.633], ["Millstone NJ", 40.5, -74.59]] as const) expect((await all(q)).some((p) => p.name === q.slice(0, -3) && p.at(lat, lon)), q).toBe(true);
    const fairviews = (await all("Fairview MD")).filter((p) => p.region.startsWith("Washington County"));
    expect(fairviews.length).toBeGreaterThan(1);
    expect(new Set(fairviews.map((p) => p.beside)).size).toBe(fairviews.length);
    // A famous mountain before a spot on the map where nobody lives.
    expect((await all("Denali"))[0]!.at(63.069, -151.006)).toBe(true);
    // But a town, however small, before the lake and the islands called like it elsewhere in the state.
    expect((await all("Mormon Lake, AZ"))[0]!.at(34.909, -111.463)).toBe(true);
    expect((await all("Pine Island, FL"))[0]!.at(28.576, -82.653)).toBe(true);
  });

  describe("a code of an airport with scheduled flights", () => {
    // Written down before it was built: such an airport counts as much as a town of 10,000 people by its code.
    const names = async (q: string, near: typeof NORMAN | null) => (await findPlaces(q, near)).map((p) => `${p.name}, ${p.region}`);
    const OHARE = "Chicago O'Hare International Airport, Illinois";

    it.each([
      ["ORD", OHARE],
      ["ord", OHARE],
      ["KORD", OHARE],
      ["LAX", "Los Angeles International Airport, California"],
      ["BNA", "Nashville International Airport, Tennessee"],
      ["OMA", "Eppley Airfield, Nebraska"],
      ["MIA", "Miami International Airport, Florida"],
      ["DEN", "Denver International Airport, Colorado"],
      ["DAY", "James M Cox Dayton International Airport, Ohio"],
      ["ITO", "Hilo International Airport, Hawaii"],
      ["PANC", "Ted Stevens Anchorage International Airport, Alaska"],
      // GeoNames calls it a terminal, lacks it, lacks its code, or has another beside it.
      ["BOI", "Boise Air Terminal, Idaho"],
      ["INL", "Falls International Airport, Minnesota"],
      ["PIE", "St. Pete–Clearwater International Airport, Florida"],
      ["PHL", "Philadelphia International Airport, Pennsylvania"],
    ])("%s puts it first", async (code, airport) => {
      for (const near of [NORMAN, { lat: 40.7, lon: -74 }]) expect((await names(code, near))[0]).toBe(airport);
    });

    it("stays behind a town of that name next door, or a bigger one, and right behind it", async () => {
      expect(await names("ORD", { lat: 41.5, lon: -99 })).toEqual(expect.arrayContaining(["Ord, Nebraska"]));
      expect((await names("ORD", { lat: 41.5, lon: -99 })).slice(0, 2)).toEqual(["Ord, Nebraska", OHARE]);
      expect((await names("ORD", NORMAN)).slice(0, 2)).toEqual([OHARE, "Ord, Nebraska"]);
      expect((await names("Katy", NORMAN)).slice(0, 2)).toEqual(["Katy, Texas", "Watertown Municipal Airport, South Dakota"]);
      expect((await names("OKC", NORMAN)).slice(0, 2)).toEqual(["Oklahoma City, Oklahoma", "OKC Will Rogers International Airport, Oklahoma"]);
    });

    it("leaves names alone that are no such code: Ely and Lee have airfields, but nobody flies there", async () => {
      for (const [q, town] of [["Ada", "Ada, Oklahoma"], ["Ely", "Ely, Nevada"], ["Rye", "Rye, New York"], ["Opp", "Opp, Alabama"], ["Iva", "Iva, South Carolina"], ["Ord NE", "Ord, Nebraska"], ["Ord Nebraska", "Ord, Nebraska"]] as const) expect((await names(q, NORMAN))[0], q).toBe(town);
      for (const q of ["Lee", "Mar", "Ely"]) expect((await names(q, NORMAN)).slice(0, 2).join(), q).not.toMatch(/International|Regional/);
    });

    it("finds each of them where the FAA has it, first or second, and nothing twice", async () => {
      expect(FLIGHTS.size).toBeGreaterThan(800);
      for (const [code, airport] of FLIGHTS) {
        const found = await findPlaces(code, NORMAN);
        const at = found.findIndex((p) => haversineKm(p, airport) < 2 && /Airport|Airfield|Field|Jetport|Terminal|Airpark|Base|Sunport|Space Port|Air Center/.test(p.name));
        expect([0, 1], `${code}: ${found[0]?.name}`).toContain(at);
        expect(new Set(found.map((p) => p.id)).size).toBe(found.length);
        expect(found.length).toBeLessThanOrEqual(8);
      }
    });
  });

  it("has airports called terminals, but not an airport's terminals, and St. George's where planes land today", async () => {
    for (const [q, name] of [["Boise airport", "Boise Air Terminal"], ["Yakima airport", "Yakima Air Terminal Airport"], ["HWD", "Hayward Air Terminal Airport"], ["VGT", "North Las Vegas Air Terminal"]] as const) expect((await findPlaces(q, NORMAN)).slice(0, 2).map((p) => p.name), q).toContain(name);
    expect((await findPlaces("London Heathrow", null)).map((p) => p.name).join()).not.toMatch(/Terminal \d/);
    // The old field, 10 km away, was closed when this one opened.
    expect(haversineKm((await findPlaces("SGU", NORMAN))[0]!, { lat: 37.036, lon: -113.51 })).toBeLessThan(1);
  });

  it("has a big city's own field second, behind the airport people fly from", async () => {
    for (const [q, flown, own] of [["Arlington airport TX", "Dallas/Fort Worth International Airport", "Arlington Municipal Airport"], ["Henderson airport NV", "Harry Reid International Airport", "Henderson Executive Airport"], ["Riverside airport CA", "Ontario International Airport", "Riverside Municipal Airport"], ["Chandler airport AZ", "Phoenix Sky Harbor International Airport", "Chandler Municipal Airport"]] as const) expect((await findPlaces(q, NORMAN)).slice(0, 2).map((p) => p.name)).toEqual([flown, own]);
  });

  it("answers the first search for an airport like every later one", async () => {
    const { places } = await placeData();
    for (const q of ["Burlington airport VT", "Columbus airport GA", "Springfield airport", "Denver airport"]) {
      const { search } = placeSearch(places);
      expect(search(q, null), q).toEqual(search(q, null));
    }
  });

  it("gives a city's main airport from there too, where a small field is nearer", async () => {
    expect(await first("Oklahoma City airport", NORMAN)).toBe("OKC Will Rogers International Airport, Oklahoma");
    expect(await first("Miami airport", { lat: 26, lon: -80 })).toBe("Miami International Airport, Florida");
    expect(await first("Omaha airport", { lat: 41.5, lon: -96 })).toBe("Eppley Airfield, Nebraska");
    // Its own airport for somebody in Columbus, Georgia.
    expect(await first("Columbus airport", { lat: 32.5, lon: -85 })).toBe("Columbus Airport, Georgia");
  });

  it("puts the one next door first, and a big city far away not behind a hamlet", async () => {
    expect(await first("Moore", NORMAN)).toBe("Moore, Oklahoma");
    expect(await first("Springfield", { lat: 39.8, lon: -89.6 })).toBe("Springfield, Illinois");
    expect(await first("Springfield", { lat: 37.2, lon: -93.3 })).toBe("Springfield, Missouri");
    expect(await first("Chicago", NORMAN)).toBe("Chicago, Illinois");
  });

  it("answers nothing to nonsense, and to whatever is typed without failing", async () => {
    expect(await findPlaces("qqxxzzyyqq", null)).toEqual([]);
    for (const odd of ["...", "🌪️🌪️", "%%%", ", ,", "0", "a".repeat(100), "st", "OK", "saint saint saint saint", "99999"]) await expect(findPlaces(odd, NORMAN)).resolves.toBeInstanceOf(Array);
  });

  it("names nothing twice alike in one list", async () => {
    for (const q of ["Springfield", "Washington", "Riverside", "Lake"]) {
      const rows = (await findPlaces(q, null)).map((p) => `${p.name}|${p.region}|${p.country}`);
      expect(new Set(rows).size).toBe(rows.length);
    }
  });

  it("finds the names of positions", async () => {
    expect(await ownPlaceName(NORMAN)).toBe("Norman, OK");
    expect(await ownPlaceName({ lat: 35.22, lon: -97.25 })).toBe("Lake Thunderbird, OK");
    expect(await ownPlaceName({ lat: 40.65, lon: -73.95 })).toBe("Brooklyn, NY");
    expect(await ownPlaceName({ lat: 48.857, lon: 2.35 })).toBe("Paris, France");
    expect(await ownPlaceName({ lat: 43.653, lon: -79.383 })).toBe("Toronto, ON");
  });
});

describe("where our towns are", () => {
  // A town out at sea gets the warnings for boats instead of its own.
  it.each([
    ["Kittery, ME", 43.088, -70.736],
    ["Bodega Bay CA", 38.333, -123.048],
    ["Bodega Bay", 38.333, -123.048],
    ["Buzzards Bay MA", 41.745, -70.618],
    ["Buzzards Bay", 41.745, -70.618],
    ["Aurora CO", 39.729, -104.832],
    ["99503", 61.19, -149.89],
    ["77090", 30.01, -95.44],
    ["99701", 64.84, -147.72],
    ["Hamlet IN", 41.379, -86.583],
    ["Lexington KY", 37.989, -84.478],
    ["Vieques PR", 18.148, -65.444],
    ["Bristol TN", 36.595, -82.189],
    ["Ardmore TN", 34.992, -86.847],
    ["Lubec ME", 44.86, -66.99],
    ["Sitka", 57.053, -135.33],
    ["San Francisco", 37.775, -122.419],
  ])("%s is on land, in town", async (q, lat, lon) => {
    const [p] = await findPlaces(q, NORMAN);
    expect(haversineKm(p!, { lat, lon })).toBeLessThan(4);
  });

  /** A dry lake in the desert, a hamlet in the marshes of the Mississippi's mouth, and a beach GeoNames has far off the Aleutians. */
  const DRY = new Set(["ZIP 93562", "West Point", "Gainor Beach"]);
  // Saved 65 m over the line, somebody in Tennessee would get Virginia's warnings. The line itself is at 36.595 there.
  it("on their own side of the state line", async () => {
    const [bristol] = await findPlaces("Bristol TN", null);
    expect(bristol!.lat).toBeLessThan(36.5945);
    const [ardmore] = await findPlaces("Ardmore TN", null);
    expect(ardmore!.lat).toBeGreaterThan(34.9915);
    const [zip] = await findPlaces("37625", null);
    expect(zip!.lat).toBeLessThan(36.5945);
  });

  // GeoNames has them in the surf, where the weather service warns boats. These points it gives a zone on land.
  it.each([
    ["Santa Monica State Beach", 34.019, -118.5054],
    ["Canaveral National Seashore", 28.7876, -80.7456],
    ["Padre Island National Seashore", 26.7046, -97.3413],
    ["Assateague Island National Seashore", 38.0562, -75.2446],
  ])("%s is ashore", async (q, lat, lon) => {
    const [p] = await findPlaces(q, null);
    expect(p!.name).toBe(q);
    expect(haversineKm(p!, { lat, lon })).toBeLessThan(0.06);
  });

  it("none is in the water, nor a county, beach or ZIP code", async () => {
    const { places } = await placeData();
    const bySquare = new Map<number, { what: string; lat: number; lon: number }[]>();
    const add = (what: string, cell: number, y: number, x: number) => {
      const p = { what, lat: Math.floor(cell / 360) - 90 + y / 65_536, lon: (cell % 360) - 180 + x / 65_536 };
      const id = squareOf(p.lat, p.lon);
      bySquare.set(id, [...(bySquare.get(id) ?? []), p]);
    };
    for (let c = 0; c + 1 < places.cells.length; c++)
      for (let i = places.cells[c]!; i < places.cells[c + 1]!; i++) {
        if (places.head.regions[places.region(i)]!.cc !== "US") continue;
        const name = places.name(i);
        if (places.kind[i]! <= KIND.county || (places.kind[i] === KIND.landmark && /\b(Beach|Seashore|Lakeshore)\b/.test(name))) add(name, c, places.lat(i), places.lon(i));
      }
    places.zip.forEach((z, i) => add(`ZIP ${z}`, places.zipCell(i), places.zipLat(i), places.zipLon(i)));
    let checked = 0;
    let wet = 0;
    const atSea: string[] = [];
    for (const [id, list] of bySquare) {
      const square = await outlinesOf(id);
      // Palau, Micronesia and the Marshall Islands have American ZIP codes and no outlines.
      if (!square.counties.length) continue;
      for (const p of list) {
        checked++;
        const km = offShoreKm(p, square);
        if (km > 0.3) wet++;
        if (km > 1 && !DRY.has(p.what)) atSea.push(`${p.what} ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}: ${km.toFixed(1)} km`);
      }
    }
    expect(checked).toBeGreaterThan(200_000);
    expect(atSea).toEqual([]);
    // On islands and dry lakes the outlines leave out; build.ts has checked each point against the exact shores.
    expect(wet).toBeLessThan(60);
  }, 60_000);
});

describe("the list", () => {
  afterEach(() => vi.useRealTimers());
  it("is read a minute after the start in a quiet moment, after five in any case", async () => {
    vi.useFakeTimers();
    let load = 0.9;
    const read = vi.fn(async () => {});
    readInQuiet(read, () => load);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(read).not.toHaveBeenCalled();
    load = 0.1;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(read).toHaveBeenCalledTimes(1);
    load = 0.9;
    readInQuiet(read, () => load);
    await vi.advanceTimersByTimeAsync(290_000);
    expect(read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(read).toHaveBeenCalledTimes(2);
  });
});

describe("the routes", () => {
  it("answer a search, and may be kept for a day", async () => {
    const res = await places(new Request("https://x.test/api/places?q=norman%20ok&near=35,-97.5"));
    expect(res.headers.get("cache-control")).toContain("s-maxage=86400");
    expect((await res.json()).places[0]).toMatchObject({ name: "Norman", region: "Oklahoma", countryCode: "US" });
  });
  it("turn down what isn't a search or a square", async () => {
    expect((await places(new Request("https://x.test/api/places?q=n"))).status).toBe(400);
    expect((await places(new Request(`https://x.test/api/places?q=${"n".repeat(101)}`))).status).toBe(400);
    for (const s of ["", "-1", "259200", "1.5", "x"]) expect((await names(new Request(`https://x.test/api/places/names?square=${s}`))).status).toBe(400);
  });
  it("say no more than that it isn't available when the files can't be read", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    const res = placesUnavailable(new Error("ENOENT: no such file or directory, open '/opt/somewhere/search.br'"));
    expect(res.status).toBe(503);
    expect(await res.text()).not.toMatch(/ENOENT|\/opt/);
  });
  it("turn away whoever asks far too often, for names as for the search", async () => {
    const ask = (route: typeof names, url: string) => route(new Request(url, { headers: { "x-forwarded-for": "10.9.8.7" } }));
    for (const [route, url] of [[names, "https://x.test/api/places/names?square=1"], [places, "https://x.test/api/places?q=73069"]] as const) {
      let last = 200;
      for (let i = 0; i < 301 && last === 200; i++) last = (await ask(route, url)).status;
      expect(last).toBe(429);
    }
  }, 60_000);
  it("hand out a square's outlines, small enough for a phone", async () => {
    const res = await names(new Request(`https://x.test/api/places/names?square=${squareOf(40.7, -74.2)}`));
    const text = await res.text();
    expect(JSON.parse(text).towns.length).toBeGreaterThan(100);
    expect(text.length).toBeLessThan(200_000);
  });
  it("write down neither the search nor the place", async () => {
    const said = (["log", "info", "warn", "error"] as const).map((m) => vi.spyOn(console, m));
    await places(new Request("https://x.test/api/places?q=norman&near=35,-97.5"));
    await names(new Request("https://x.test/api/places/names?square=180525"));
    for (const s of said) expect(s).not.toHaveBeenCalled();
  });
});

it("the files stay small enough to be in the repository", () => {
  const dir = path.join(process.cwd(), "src/lib/place-search/data");
  expect(readFileSync(path.join(dir, "search.br")).length).toBeLessThan(12_000_000);
  expect(readFileSync(path.join(dir, "names.bin")).length).toBeLessThan(8_000_000);
  expect(brotliDecompressSync(readFileSync(path.join(dir, "search.br"))).length).toBeLessThan(32 * 1024 * 1024);
});
