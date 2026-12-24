import { describe, expect, it } from "vitest";
import { withBasemapKey } from "./basemap-key";

describe("withBasemapKey", () => {
  it("goes on every request to CARTO", () => {
    expect(withBasemapKey("https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json", "k 1")).toBe("https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json?key=k%201");
    expect(withBasemapKey("https://tiles-a.basemaps.cartocdn.com/v/{z}/1.pbf?v=2", "k")).toBe("https://tiles-a.basemaps.cartocdn.com/v/{z}/1.pbf?v=2&key=k");
  });

  it("is never sent to anyone else, nor twice", () => {
    for (const url of ["https://tiles.maps.eox.at/a.jpg", "https://evil.example/?u=https://basemaps.cartocdn.com/", "https://basemaps.cartocdn.com.evil.example/a", "/vendor/a.json"]) expect(withBasemapKey(url, "k")).toBe(url);
    expect(withBasemapKey("https://basemaps.cartocdn.com/a?key=k", "k")).toBe("https://basemaps.cartocdn.com/a?key=k");
  });

  it("changes nothing without a key", () => {
    for (const none of [undefined, ""]) expect(withBasemapKey("https://basemaps.cartocdn.com/a", none)).toBe("https://basemaps.cartocdn.com/a");
  });
});
