import { describe, expect, it } from "vitest";
import { reportsNear, townOf, type AirportNow } from "./now";

describe("what the nearest airports report", () => {
  const now = Date.parse("2026-12-24T15:00:00Z");
  const place = { lat: 46.8, lon: -92.1 };
  /** `north`: km north of the place. */
  const airport = (id: string, north: number, falls = "", minutes = 10): AirportNow => ({ id, town: null, lat: place.lat + north / 111.2, lon: place.lon, at: now - minutes * 60_000, falls });
  const near = (...airports: AirportNow[]) => reportsNear(airports, place, now);

  it("goes by the nearest that counts: 40 km, an hour, and nothing from ahead", () => {
    expect(near(airport("KAAA", 30), airport("KBBB", 12, "-SN")).nearest).toMatchObject({ airport: { id: "KBBB" }, deg: 0, minutes: 10, falls: { code: "-SN" } });
    expect(near(airport("KAAA", 30, "-SN"), airport("KBBB", 12)).nearest).toMatchObject({ airport: { id: "KBBB" }, falls: null });
    for (const minutes of [61, -11, -1440]) expect(near(airport("KAAA", 30), airport("KBBB", 12, "-SN", minutes)).nearest?.airport.id).toBe("KAAA");
    expect(near(airport("KBBB", 12, "-SN", -5)).nearest).toMatchObject({ minutes: 0 });
    expect(near(airport("KAAA", 41, "-FZRA"))).toEqual({ nearest: null, ice: null, falling: [] });
    expect(reportsNear(undefined, place, now)).toEqual({ nearest: null, ice: null, falling: [] });
  });

  it("asks the three nearest for freezing rain, and a little longer", () => {
    expect(near(airport("KAAA", 5, "SN -FZRA"))).toMatchObject({ nearest: { falls: { descriptor: "FZ", phenomena: ["RA"] } }, ice: { airport: { id: "KAAA" } } });
    const three = [airport("KAAA", 5, "-SN"), airport("KBBB", 12), airport("KCCC", 20, "-FZDZ")];
    expect(near(...three)).toMatchObject({ nearest: { airport: { id: "KAAA" } }, ice: { airport: { id: "KCCC" } } });
    expect(near(airport("KDDD", 15), ...three).ice).toBeNull();
    expect(near(airport("KAAA", 5, "-FZRA", 74))).toMatchObject({ nearest: null, ice: { airport: { id: "KAAA" } } });
    expect(near(airport("KAAA", 5, "-FZRA", 76)).ice).toBeNull();
  });

  it("doesn't let a mountain top speak for the valley, nor the valley for the mountain", () => {
    // Glenwood Springs, March 6, 2025: heavy snow on Sunlight Peak, light rain down at Rifle.
    const [peak, rifle] = [{ ...airport("K5SM", 14, "+SN"), elevM: 3229 }, { ...airport("KRIL", 35, "-RA"), elevM: 1676 }];
    const at = (elevM?: number) => reportsNear([peak, rifle], { ...place, elevM }, now).nearest?.airport.id;
    expect([at(1757), at(3100), at(2500)]).toEqual(["KRIL", "K5SM", undefined]);
    // Where the forecast doesn't know the place's height (0 with some sources), the lowest airport's stands for it.
    expect([at(), at(0)]).toEqual(["KRIL", "KRIL"]);
    // Freezing rain as well, and airports without a height count as before.
    expect(reportsNear([{ ...peak, falls: "-FZRA" }, rifle], { ...place, elevM: 1757 }, now).ice).toBeNull();
    expect(reportsNear([airport("KAAA", 5, "-SN"), peak], { ...place, elevM: 1757 }, now).nearest?.airport.id).toBe("KAAA");
  });

  it("lets fresher reports of rain speak where the nearest was dry over half an hour ago, when there are two and none is dry", () => {
    // Philadelphia, December 28, 2026, 12:46 UTC: dry at KPNE at 11:54, rain from 12:01 on.
    const [trenton, doylestown] = [airport("KTTN", 35, "-RA", 12), airport("KDYL", 30, "-DZ", 20)];
    const by = (...airports: AirportNow[]) => near(...airports).nearest?.airport.id;
    expect(by(airport("KPNE", 10, "", 52), trenton, doylestown)).toBe("KDYL");
    expect(by(airport("KPNE", 10, "", 25), trenton, doylestown)).toBe("KPNE");
    expect(by(airport("KPNE", 10, "-SN", 52), trenton, doylestown)).toBe("KPNE");
    // One alone is wrong more often than right, and so are two beside a dry one: SeaTac, December 10, 2023, drizzle at Tacoma.
    expect(by(airport("KPNE", 10, "", 52), trenton)).toBe("KPNE");
    expect(by(airport("KPNE", 10, "", 52), trenton, doylestown, airport("KPHL", 22, "", 15))).toBe("KPNE");
  });

  it("lets one fresh report of thunder speak over an old dry one, also beside a dry airport", () => {
    // Fort Lauderdale, July 3, 2026, 14:30 UTC: dry at KHWO 37 minutes ago, a thunderstorm at KFXE and KPMP now, Miami dry.
    const [fxe, pmp, mia] = [airport("KFXE", 13, "TSRA", 4), airport("KPMP", 20, "+TSRA", 7), airport("KMIA", 35, "", 18)];
    const by = (...airports: AirportNow[]) => near(...airports).nearest?.airport.id;
    expect(by(airport("KHWO", 11, "", 37), fxe, pmp, mia)).toBe("KFXE");
    expect(by(airport("KHWO", 11, "", 37), mia, airport("KPMP", 20, "TS", 7))).toBe("KPMP");
    expect(by(airport("KHWO", 11, "", 37), mia, airport("KPMP", 20, "-TSFZRA", 7))).toBe("KPMP");
    // Not over a nearer airport's ice, nor from further than it's heard over a nearer one's rain.
    const old = airport("KHWO", 11, "", 37);
    expect([by(old, airport("KAAA", 14, "FZRA"), airport("KBBB", 15, "TSRA")), by(old, airport("KAAA", 14, "-RA"), airport("KBBB", 38, "TSRA")), by(old, airport("KAAA", 12, "-RA"), fxe)]).toEqual(["KAAA", "KAAA", "KFXE"]);
    // Rain and thunder in two words: Biloxi, January 25, 2026.
    expect(near(airport("KBIX", 5, "TS -RA")).nearest?.falls).toMatchObject({ code: "-RA", intensity: "light", thunder: "here" });
    // A fresh dry one keeps the word, and thunder only near an airport isn't thunder at it.
    expect(by(airport("KHWO", 11, "", 27), fxe)).toBe("KHWO");
    expect(by(airport("KHWO", 11, "", 37), airport("KFXE", 13, "-VCTSRA", 4))).toBe("KHWO");
  });

  it("tells of freezing rain from whichever airport speaks", () => {
    const old = [5, 6, 7].map((km) => airport(`KA${km}A`, km, "", 45));
    const { nearest, ice } = near(...old, airport("KDDD", 20, "FZRA"), airport("KEEE", 25, "-FZRA"));
    expect([nearest?.airport.id, ice?.airport.id]).toEqual(["KDDD", "KDDD"]);
  });

  it("names the town, not the airport, and no other town", () => {
    expect(["Oklahoma City/Will Rogers Wld, OK, US", "Duluth Intl, MN, US", "St Cloud Rgnl, MN, US", "", null].map(townOf)).toEqual(["Oklahoma City", "Duluth", "St Cloud", null, null]);
    expect(["Orange County, CA, US", "Lake County Muni, IL, US", "Boone Co, KY, US", "Smith Mem, KS, US", "Tinker AFB, OK, US"].map(townOf)).toEqual(["Orange County", "Lake County", "Boone County", null, "Tinker AFB"]);
  });
});
