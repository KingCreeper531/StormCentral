import { describe, expect, it } from "vitest";
import type { AppLocation } from "@/store/app-store";
import { urlLocation, viewQuery } from "./use-url-sync";

// Followed by GPS: full precision; the address bar holds it to 4 decimals.
const here: AppLocation = { lat: 35.222641, lon: -97.439517, name: "Norman", source: "gps" };
const url = (q: string) => new URLSearchParams(q);

describe("urlLocation", () => {
  it("keeps the persisted place (and its source) when the URL is that place", () => {
    expect(urlLocation(url("mode=daily&lat=35.2226&lon=-97.4395&name=Norman"), here)).toBeNull();
    expect(urlLocation(url("lat=0.0000&lon=0.0000"), { ...here, lat: -0.00001, lon: 0.00002 })).toBeNull();
  });

  it("opens a shared link to somewhere else", () => {
    expect(urlLocation(url("lat=41.8781&lon=-87.6298&name=Chicago"), here)).toEqual({ lat: 41.8781, lon: -87.6298, name: "Chicago", source: "url" });
    expect(urlLocation(url("lat=35.2227&lon=-97.4395"), here)).toEqual({ lat: 35.2227, lon: -97.4395, name: "35.22, -97.44", source: "url" });
  });

  it("doesn't take the sender's \"My location\" for the reader's: a warning there isn't at their place", () => {
    expect(urlLocation(url("lat=35.3400&lon=-97.4900&name=My+location"), here)).toEqual({ lat: 35.34, lon: -97.49, name: "35.34, -97.49", source: "url" });
  });

  it("ignores missing or out-of-range coordinates", () => {
    expect(urlLocation(url("mode=daily"), here)).toBeNull();
    expect(urlLocation(url("lat=&lon="), here)).toBeNull();
    expect(urlLocation(url("lat=95&lon=10"), here)).toBeNull();
  });
});

describe("viewQuery", () => {
  it("names the mode and place, and the archive time only while looking back", () => {
    expect(viewQuery({ mode: "severe", location: here, archiveAt: null })).toBe("mode=severe&lat=35.2226&lon=-97.4395&name=Norman");
    expect(viewQuery({ mode: "severe", location: here, archiveAt: Date.UTC(2013, 4, 20, 20) })).toContain("at=2013-05-20T20%3A00Z");
  });

  it("keeps what else is in the address", () => {
    expect(viewQuery({ mode: "daily", location: here, archiveAt: null }, "?style=abc&mode=severe&at=2013-05-20T20:00Z")).toBe("style=abc&mode=daily&lat=35.2226&lon=-97.4395&name=Norman");
  });

  it("puts no \"My location\" into the address, nor leaves the name of the place before", () => {
    const nameless = { ...here, name: "My location" };
    expect(viewQuery({ mode: "daily", location: nameless, archiveAt: null }, "?mode=daily&name=Tulsa")).toBe("mode=daily&lat=35.2226&lon=-97.4395");
    // Reloading keeps it as it was.
    expect(urlLocation(url(viewQuery({ mode: "daily", location: nameless, archiveAt: null })), nameless)).toBeNull();
  });

  it("opens the same place again without changing where it came from", () => {
    expect(urlLocation(url(viewQuery({ mode: "severe", location: here, archiveAt: null })), here)).toBeNull();
  });
});
