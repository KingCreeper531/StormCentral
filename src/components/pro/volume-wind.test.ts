import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { StormWindState } from "@/hooks/use-storm-wind";
import type { NoWind, WindRadar } from "@/lib/pro/wind/radars";
import type { StormWind } from "@/lib/pro/wind/storm-wind";
import { DEFAULT_VOLUME3D } from "@/store/pro-store";
import { VolumeWind, whyNot } from "./volume-wind";

const t = Object.assign((s: string, v: Record<string, unknown> = {}) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k])), { plural: vi.fn() }) as unknown as Parameters<typeof whyNot>[1];
const km = (n: number) => `${Math.round(n)} km`;
const radar = (icao: string, far: number): WindRadar => ({ icao, km: far, lat: 32, lon: -85 });
const radars: [WindRadar, WindRadar] = [radar("KMXX", 39), radar("KEOX", 114)];

describe("why there's no wind from two radars", () => {
  const now = Date.UTC(2026, 11, 23, 20);
  const words = (no: NoWind, at: number | null = now) => whyNot(no, t, km, at);

  it("names the radars and what's in the way", () => {
    expect(words({ why: "far", radars: [radar("KMXX", 39), radar("KEOX", 171)] })).toContain("only KMXX is near enough (39 km). The next one, KEOX, is 171 km away, and both have to be within 150 km");
    expect(words({ why: "far", radars: [radar("KMXX", 160), radar("KEOX", 171)] })).toContain("KMXX (160 km) and KEOX (171 km), are too far away");
    expect(words({ why: "opposite", radars })).toContain("KMXX (39 km) and KEOX (114 km) look at the storm from opposite sides");
    expect(words({ why: "same-side", radars })).toContain("from the same side");
    expect(words({ why: "little-echo", radars })).toContain("KMXX and KEOX both see too little echo");
    expect(words({ why: "no-motion", radars })).toContain("Storm vector tool");
  });

  it("counts a silent radar's minutes from now, and not at all when looking back", () => {
    const silent: NoWind = { why: "silent", radars, icao: "KEOX", last: now - 33 * 60_000 };
    expect(words(silent)).toContain("KEOX has sent nothing for 33 minutes");
    expect(words(silent, null)).toBe("Not possible: KEOX has no volume from this time.");
    expect(words({ ...silent, last: null })).toBe("Not possible: KEOX has no volume from this time.");
  });
});

describe("what the 3D panel says about the wind", () => {
  const time = Date.UTC(2019, 2, 3, 20, 1);
  const wind: StormWind = { groundKm: 0.1, east: new Float32Array(), north: new Float32Array(), up: new Float32Array(), rising: { ms: 27.4, km: 2.6 }, sinking: { ms: 3, km: 7 }, fromKm: 1.1 };
  const ready = { state: "ready", wind, shells: null, radars: [{ icao: "KMXX", km: 39, time }, { icao: "KEOX", km: 114, time: time + 180_000 }], motion: { east: 25, north: 10 }, coarse: false } satisfies StormWindState;
  const panel = (state: StormWindState, on = true) => {
    const html = renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(VolumeWind, { wind: state, settings: { ...DEFAULT_VOLUME3D, wind: on }, ground: 0.1, at: time, onChange: () => {} })));
    return html.replace(/<[^>]*>/g, " ").replaceAll("&#x27;", "'").replace(/\s+/g, " ");
  };

  it("says how much it loads while it's off", () => {
    expect(panel({ state: "off" }, false)).toContain("Loads about 10 to 50 MB");
  });

  it("asks first where loading may cost money, with the size", () => {
    const words = panel({ state: "ask", bytes: 16.2e6, load: () => {} });
    expect(words).toContain("This connection may cost money or be slow. Load 16 MB");
  });

  it("says a range that was worked out, from which radars, and from what height", () => {
    const words = panel(ready);
    expect(words).toContain("roughly 25 to 30 m/s");
    expect(words).toContain("Worked out, not measured; the strongest part is usually stronger.");
    expect(words).toMatch(/KMXX, .* away, 2001Z/);
    expect(words).toMatch(/KEOX, .* away, 2004Z/);
    expect(words).toMatch(/Both see it from .* up/);
    expect(words).toMatch(/Motion Moving ENE at \d/);
    expect(words).toContain("a tornado doesn't");
    // Shells farther out can be stronger than what's said.
    expect(words).toMatch(/strongest within .* of the spot/);
    // Weak air has no number.
    expect(words).toContain("Sinking air under 5 m/s");
    expect(words).not.toMatch(/at least|maximum|27/i);
  });

  it("gives no rising or sinking air where a radar is too far for it", () => {
    const words = panel({ ...ready, coarse: true, radars: [ready.radars[0]!, { ...ready.radars[1]!, km: 140 }], wind: { ...wind, up: null, rising: null, sinking: null } });
    expect(words).toContain("Can't be told: KEOX is over");
    expect(words).not.toMatch(/roughly|strongest/);
    expect(words).not.toContain("Rising and sinking air from");
  });
});
