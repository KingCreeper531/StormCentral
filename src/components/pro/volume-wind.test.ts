import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { StormWindState } from "@/hooks/use-storm-wind";
import type { NoWind, WindRadar } from "@/lib/pro/wind/radars";
import type { StormWind } from "@/lib/pro/wind/storm-wind";
import { DEFAULT_VOLUME3D } from "@/store/pro-store";
import type { SceneSurface } from "./volume-canvas";
import { useWindSurfaces, VolumeWind, whyNot } from "./volume-wind";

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

  it("says when a radar scans slowly", () => {
    const slow: NoWind = { why: "slow", radars, icao: "KEOX" };
    expect(words(slow)).toBe("Not possible right now: KEOX is scanning slowly, for snow and clear air. The wind needs its faster storm scans.");
    expect(words(slow, null)).toBe("Not possible: KEOX was scanning slowly then, for snow and clear air. The wind needs its faster storm scans.");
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
  const wind: StormWind = { groundKm: 0.1, east: new Float32Array(), north: new Float32Array(), strong: true, up: new Float32Array(), rising: { ms: 27.4, km: 2.6 }, sinking: { ms: 3, km: 7 }, fromKm: 1.1 };
  const ready = { state: "ready", wind, shells: null, radars: [{ icao: "KMXX", km: 39, time }, { icao: "KEOX", km: 114, time: time + 180_000 }], motion: { east: 25, north: 10 }, clear: true, coarse: false } satisfies StormWindState;
  const html = (state: StormWindState, on = true) => renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(VolumeWind, { wind: state, settings: { ...DEFAULT_VOLUME3D, wind: on }, ground: 0.1, at: time, onChange: () => {} })));
  const panel = (state: StormWindState, on = true) => {
    return html(state, on).replace(/<[^>]*>/g, " ").replaceAll("&#x27;", "'").replace(/\s+/g, " ");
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
    // The note about the numbers is there once, for both; what's worked out are the arrows too.
    expect(words.split("In a steady storm the real peak is usually stronger, but the number can also be too high.")).toHaveLength(2);
    expect(words).toContain("Speeds, arrows and stripes are worked out, not measured.");
    expect(words).toMatch(/KMXX, .* away, 2001Z/);
    expect(words).toMatch(/KEOX, .* away, 2004Z/);
    expect(words).toMatch(/Both see it from about .* up/);
    expect(words).toMatch(/Motion Moving ENE at about \d/);
    expect(words).toContain("a tornado doesn't");
    // Shells farther out can be stronger than what's said.
    expect(words).toMatch(/The strongest within .* of the spot/);
    // Weak air has no number.
    expect(words).toContain("Sinking air under 5 m/s");
    expect(words).not.toMatch(/at least|maximum|27/i);
  });

  it("doesn't take a motion out of the arrows that isn't clear, and says how to", () => {
    const words = panel({ ...ready, clear: false });
    expect(words).toContain("Motion Not clear from the echo here.");
    expect(words).toContain("The arrows show the wind over the ground. To take the storm's motion out of them, mark it with the Storm vector tool.");
    expect(words).not.toMatch(/Moving|Without the storm's motion/);
    expect(panel(ready)).toContain("Without the storm's motion");
    // And they're drawn that way, whatever was chosen.
    const n = 41 * 41 * 31;
    const known = { ...ready, wind: { ...wind, east: new Float32Array(n).fill(20), north: new Float32Array(n).fill(5) } };
    const arrows = (state: StormWindState, windRelative: boolean) => {
      let got: SceneSurface[] = [];
      const Probe = () => ((got = useWindSurfaces(state, { ...DEFAULT_VOLUME3D, windRelative }, true)), null);
      renderToStaticMarkup(createElement(Probe));
      return got[0]!.mesh;
    };
    const ground = arrows(known, false);
    expect(arrows(known, true)).not.toEqual(ground);
    expect(arrows({ ...known, clear: false }, true)).toEqual(ground);
  });

  it("gives no rising or sinking air where a radar is too far for it", () => {
    const words = panel({ ...ready, coarse: true, radars: [ready.radars[0]!, { ...ready.radars[1]!, km: 140 }], wind: { ...wind, up: null, rising: null, sinking: null } });
    expect(words).toContain("Can't be told: KEOX is over");
    expect(words).not.toMatch(/roughly|strongest|real peak/);
    expect(words).not.toContain("Rising and sinking air from");
  });

  it("gives no rising or sinking air in rain and snow without a strong storm, and says so", () => {
    const words = panel({ ...ready, wind: { ...wind, strong: false, up: null, rising: null, sinking: null } });
    expect(words).toContain("Rising and sinking air Can't be told here: this is rain or snow without a strong storm.");
    expect(words).not.toMatch(/roughly|under 5|real peak|Sinking air/);
    expect(words).not.toContain("Rising and sinking air from");
    expect(words).toContain("Arrows at");
  });

  it("leaves the note about too high numbers out when there's no number", () => {
    const words = panel({ ...ready, wind: { ...wind, rising: { ms: 4, km: 5 }, sinking: null } });
    expect(words).toMatch(/Rising air under .*Sinking air under/);
    expect(words).not.toContain("real peak");
  });

  it("tells a screen reader how far it is, and the sliders' heights and speeds", () => {
    const status = (state: StormWindState) => html(state).match(/<div role="status"[^>]*>(.*?)<\/div>/)![1]!.replace(/<[^>]*>/g, "").replaceAll("&#x27;", "'");
    expect(status({ state: "loading", bytes: null, radars: [] } as unknown as StormWindState)).toBe("Looking for two radars…");
    expect(status({ state: "solving" } as unknown as StormWindState)).toBe("Working out the wind…");
    expect(status({ state: "no", no: { why: "little-echo", radars } })).toContain("too little echo");
    expect(status(ready)).toBe("The wind is ready.");
    const sliders = [...html(ready).matchAll(/<input[^>]*type="range"[^>]*>/g)].map((m) => m[0].match(/aria-valuetext="([^"]*)"/)?.[1]);
    expect(sliders).toHaveLength(2);
    expect(sliders[0]).toMatch(/\d\s(kft|km)$/);
    expect(sliders[1]).toMatch(/^\d.*(m\/s|kt|mph|km\/h)/);
  });
});
