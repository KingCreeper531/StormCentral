import { deflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { HAZARD_COLORS } from "../alerts";
import type { WeatherAlert } from "../api/types";
import { FLOOD_COLOR, RIVER_BANKS } from "../flood-looks";
import { LEVELS } from "./now";
import { AGAIN, AROUND_IT, CELLS, CHANGE } from "./plain-under";
import { weatherOf } from "./weather";
import { sunPosition } from "../astro/sun";
import { DECODED_SCALES, NOAA_REFLECTIVITY, NOAA_VELOCITY, scaleColor } from "../pro/scales";
import { GROUNDS } from "../map/style";
import { safeColor } from "../radar/safe-colors";
import { BOTTOM, COLUMNS, LEFT, piecesIn, RIGHT, ROWS, TOP } from "./area";
import { SHADERS } from "./ground-layer";
import { LOOKS, snowColor, type Look, type LookName } from "./looks";
import { fresh, LIMITS, pictureName, readPictureName, unpackLine } from "./now";
import { readPng, shrink, writeGray16 } from "./png";
import { nightAt, sunHeight } from "./sun";

describe("the area of the living map's pictures", () => {
  it("has square pieces", () => expect((BOTTOM - TOP) / ROWS).toBeCloseTo((RIGHT - LEFT) / COLUMNS, 12));
  it("gives the pieces in view, and none elsewhere", () => {
    expect(piecesIn({ west: -180, south: -80, east: 180, north: 80 })).toHaveLength(COLUMNS * ROWS);
    expect(piecesIn({ west: -105.1, south: 39.6, east: -104.9, north: 39.8 })).toHaveLength(1);
    expect(piecesIn({ west: -160, south: 19, east: -155, north: 22 })).toEqual([]);
    expect(piecesIn({ west: 5, south: 45, east: 10, north: 50 })).toEqual([]);
  });
});

describe("the names of the pictures", () => {
  const time = Date.UTC(2026, 11, 28);
  it("say what they are, and nothing else is one", () => {
    expect(readPictureName(pictureName("snow", time, 1024))).toEqual({ part: "snow", time, width: 1024, piece: null });
    expect(readPictureName(pictureName("snow", time, "near-15-9"))).toEqual({ part: "snow", time, width: null, piece: [15, 9] });
    for (const bad of ["snow-1798416000-4096.png", "snow-1798416000-512.png", "wet-1798416000-2048.png", "echo-1798416000-near-1-1.png", "snow-1798416000-near-16-1.png", "snow-1798416000-near-01-1.png", "../snow-1798416000-1024.png", "snow-1798416000-1024.png/..", "rain-1798416000-1024.png", "snow-1-1024.png", ""]) expect(readPictureName(bad)).toBeNull();
  });
  it("are used while they're new enough, and never from the future", () => {
    expect(fresh("snow", time, time + LIMITS.snow - 1)).toBe(true);
    expect(fresh("snow", time, time + LIMITS.snow)).toBe(false);
    expect(fresh("rivers", time + 2 * 3_600_000, time)).toBe(false);
    expect(fresh("wet", null, time)).toBe(false);
  });
  it("lines are the first point and the steps from it", () => expect(unpackLine([-822563, 313560, 12, -5])).toEqual([[-82.2563, 31.356], [-82.2551, 31.3555]]));
});

describe("night on the living map", () => {
  it("has the sun where the rest of the app has it", () => {
    for (const [iso, lat, lon] of [["2026-12-28T23:00:00Z", 41.9, -87.7], ["2026-06-21T03:30:00Z", 47.6, -122.3], ["2026-03-20T12:00:00Z", 25.8, -80.2]] as const) {
      const at = Date.parse(iso);
      expect(sunHeight(at, lat, lon)).toBeCloseTo(Math.sin((sunPosition(new Date(at), lat, lon).altitude * Math.PI) / 180), 6);
    }
  });
  it("comes from the east", () => {
    const at = Date.parse("2026-12-28T23:00:00Z");
    expect(nightAt(at, 40.7, -74)).toBe(1);
    expect(nightAt(at, 41.9, -87.7)).toBeGreaterThan(0.1);
    expect(nightAt(at, 41.9, -87.7)).toBeLessThan(1);
    expect(nightAt(at, 34, -118.2)).toBe(0);
  });
});

describe("the pictures' PNG", () => {
  it("comes back as it was, in 16 steps", async () => {
    const data = Uint8Array.from({ length: 35 }, (_, i) => (i % 16) * 17);
    const png = await writeGray16(data, 7, 5);
    expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    // Four bits a pixel, which our own reader has no need for.
    expect(png[24]).toBe(4);
    await expect(readPng(png)).rejects.toThrow();
  });
  it("is read whatever way its rows are written", async () => {
    // Two pixels of red, green, blue, alpha, and each of the five ways once.
    const rows = [[0, 10, 20, 30, 40, 50, 60, 70, 80], [1, 10, 20, 30, 40, 40, 40, 40, 40], [2, 0, 0, 0, 0, 0, 0, 0, 0], [3, 5, 10, 15, 20, 20, 20, 20, 20], [4, 0, 0, 0, 0, 0, 0, 0, 0]].flat();
    const u32 = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
    const part = (kind: string, body: number[]) => [...u32(body.length), ...[...kind].map((c) => c.charCodeAt(0)), ...body, 0, 0, 0, 0];
    const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...part("IHDR", [...u32(2), ...u32(5), 8, 6, 0, 0, 0]), ...part("IDAT", [...deflateSync(Uint8Array.from(rows))]), ...part("IEND", [])]);
    const { data, channels } = await readPng(png);
    expect(channels).toBe(4);
    for (let y = 0; y < 5; y++) expect([...data.slice(y * 8, y * 8 + 8)]).toEqual([10, 20, 30, 40, 50, 60, 70, 80]);
    await expect(readPng(png.slice(0, 70))).rejects.toThrow();
    await expect(readPng(new TextEncoder().encode("<html>sorry</html>"))).rejects.toThrow();
  });
  it("lets others have their turn while it works", async () => {
    let turns = 0;
    const other = setInterval(() => turns++, 1);
    const [w, h] = [2048, 1280];
    const begun = performance.now();
    await shrink(new Uint8Array(w * h).fill(9), w, h, 2);
    await writeGray16(new Uint8Array(w * h).fill(9), w, h);
    clearInterval(other);
    // At least one for every 60 ms, also on a busy computer.
    expect(turns).toBeGreaterThanOrEqual(Math.floor((performance.now() - begun) / 60));
  });
  it("shrinks to the average", async () => expect([...(await shrink(Uint8Array.from([0, 10, 100, 100, 20, 30, 100, 100]), 4, 2, 2))]).toEqual([15, 100]));
});

/* ---------- Radar and warnings first ---------- */

type Rgb = [number, number, number];
const each = (f: (i: number) => number): Rgb => [0, 1, 2].map((i) => Math.min(1, Math.max(0, f(i)))) as Rgb;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb;
/** What the shaders (ground-layer) make of the ground: this has to be changed with them. `near`: a warning or a tracked storm is there; `relief`: 1 a slope in the full light, -1 in the full shade. */
function groundOf({ land, light }: Look, { snow = 0, thin = 0, night = 0, lights = 0, near = 0, relief = 0 }): Rgb {
  const slope = relief * (light ? 1 : 1 - near);
  const hill = 1 + slope * land.hills[(snow || thin ? 2 : 0) + (slope > 0 ? 0 : 1)]!;
  const day = each((i) => mix((snow ? land.deep[i]! : thin ? land.thin[i]! : land.dry[i]!) * hill * (light ? mix(1, land.dark[i]!, night * (1 - 0.95 * near)) : 1), land.plain[i]!, land.plain[3] * near));
  if (!light) return day;
  const dark = night * (1 - light.close[2] * near);
  const lit = lights ** light.glow[3] * (1 - 0.95 * near);
  const stays = mix(mix(1, light.shade[3], dark), light.keeps, Math.min(1, lit * 1.4) * dark);
  return each((i) => day[i]! * stays + light.shade[i]! * dark * (1 - lit) + light.glow[i]! * lit * dark);
}
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** What people see who lack one kind of cones, in linear light: Machado, Oliveira and Fernandes 2009, severity 1 (as in safe-colors.test), the last one blue-yellow. */
const EYES = {
  usual: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
type Eyes = keyof typeof EYES;
/** CIE L*a*b*: how different two colors look. */
function lab(color: Rgb, eyes: Eyes): Rgb {
  const c = color.map(linear);
  const [r, g, b] = EYES[eyes].map((row) => Math.min(1, Math.max(0, row.reduce((sum, m, i) => sum + m * c[i]!, 0)))) as Rgb;
  const [x, y, z] = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089].map((t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)) as Rgb;
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const apart = (a: Rgb, b: Rgb, eyes: Eyes) => Math.hypot(...lab(a, eyes).map((v, i) => v - lab(b, eyes)[i]!));
const PALETTES = { usual: (dbz: number) => scaleColor(NOAA_REFLECTIVITY, dbz)!, safe: safeColor };
/** How much an echo, at the radar's usual opacity, differs from the ground beside it. */
const seen = (ground: Rgb, dbz: number, eyes: Eyes, palette: keyof typeof PALETTES) => apart(each((i) => mix(ground[i]!, PALETTES[palette](dbz)[i]! / 255, 0.85)), ground, eyes);
const DBZ_FINE = Array.from({ length: 27 }, (_, i) => 5 + i * 2.5);
const DBZ = Array.from({ length: 13 }, (_, i) => 5 + i * 5);
/** The least share of what it differs by on the plain map that any echo of 5 to 65 dBZ keeps. */
const share = (ground: Rgb, plain: Rgb, eyes: Eyes, palette: keyof typeof PALETTES) => Math.min(...DBZ.map((d) => seen(ground, d, eyes, palette) / seen(plain, d, eyes, palette)));
const say = (...words: unknown[]) => void (process.env.SHOW && console.log(...words));

const TODAY: Record<LookName, Rgb> = { dark: hex(GROUNDS.dark), light: hex(GROUNDS.light), streets: hex(GROUNDS.streets) };
const PLACES = {
  "snow by day": { snow: 1 }, "thin snow by day": { thin: 1 }, "snow in the light": { snow: 1, relief: 1 }, "snow in the shade": { snow: 1, relief: -1 }, "bare land by day": {}, "a steep slope in the shade": { relief: -1 }, "a slope in the light": { relief: 1 },
  "snow at night": { snow: 1, night: 1 }, "thin snow at night": { thin: 1, night: 1 }, "a town at night": { night: 1, lights: 0.3 }, "a city on snow at night": { night: 1, snow: 1, lights: 1 }, "a town on snow at night": { night: 1, snow: 1, lights: 0.3 }, "land at night": { night: 1 }, "the brightest city at night": { night: 1, lights: 1 }, "a city at night": { night: 1, lights: 0.6 },
};

describe("the ground beside the radar, for all eyes and both palettes", () => {
  const all = (Object.keys(EYES) as Eyes[]).flatMap((eyes) => (["usual", "safe"] as const).map((palette) => [eyes, palette] as const));
  // Under an echo and around it the ground is plain (plain-under): there it differs from it as it always did.
  it.each(["dark", "light", "streets"] as LookName[])("is today's own where an echo lies: %s", (name) => {
    const plain = LOOKS[name].land.plain.slice(0, 3) as Rgb;
    for (const [eyes, palette] of all) expect(share(plain, TODAY[name], eyes, palette)).toBeGreaterThan(0.99);
  });
  // The other way round: no snow and no city may pass for an echo. A difference of 2 can just be seen.
  it.each(Object.entries(PLACES))("looks like no echo itself on the dark map: %s", (what, on) => {
    const ground = groundOf(LOOKS.dark, on);
    for (const [eyes, palette] of all) {
      const least = Math.min(...DBZ_FINE.map((d) => apart(ground, each((i) => mix(TODAY.dark[i]!, PALETTES[palette](d)[i]! / 255, 0.85)), eyes)));
      say("like an echo", what, eyes, palette, least.toFixed(1));
      expect(least, `${eyes}, ${palette}`).toBeGreaterThan(8.5);
    }
  });
  // All of the ground is plain there (living-layer): snow, cities and hills in the light are as gray as calm wind.
  it.each(["bare land by day", "land at night"] as const)("looks like no wind on the velocity picture either: %s", (what) => {
    const ground = groundOf(LOOKS.dark, { ...PLACES[what], near: 1 });
    for (const scale of [NOAA_VELOCITY, DECODED_SCALES.vel])
      for (const eyes of Object.keys(EYES) as Eyes[]) {
        const least = Math.min(...Array.from({ length: 81 }, (_, i) => i * 2 - 80).map((kt) => apart(ground, each((i) => mix(TODAY.dark[i]!, scaleColor(scale, kt)![i]! / 255, 0.85)), eyes)));
        say("like wind", what, eyes, least.toFixed(1));
        expect(least, eyes).toBeGreaterThan(8.5);
      }
  });
  it("is as bright at the edges of a city as it looks from afar, and never brighter than its middle", () => {
    const bright = Array.from({ length: 21 }, (_, i) => lab(groundOf(LOOKS.dark, { night: 1, lights: i / 20 }), "usual")[0]);
    expect(bright.at(-1)).toBeCloseTo(Math.max(...bright), 5);
    expect(bright.at(-1)).toBeGreaterThan(38);
  });
  it("is plain near warnings and tracked storms", () => {
    for (const [what, on] of Object.entries(PLACES))
      for (const [eyes, palette] of all) expect(share(groundOf(LOOKS.dark, { ...on, near: 1 }), TODAY.dark, eyes, palette), `${what}, ${eyes}, ${palette}`).toBeGreaterThan(0.9);
  });
});

describe("the rivers' colors", () => {
  const near = ["Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning", "Flood Warning", "Snow Squall Warning"];
  it("have banks no warning's line has, for any eyes", () => {
    for (const eyes of Object.keys(EYES) as Eyes[])
      for (const w of near) {
        const d = apart(hex(RIVER_BANKS), hex(HAZARD_COLORS[w]!), eyes);
        const core = Math.min(...LEVELS.map((l) => apart(hex(FLOOD_COLOR[l]), hex(HAZARD_COLORS[w]!), eyes)));
        say("river", eyes, w, "banks", d.toFixed(0), "closest level", core.toFixed(0));
        expect(d, `${w}, ${eyes}`).toBeGreaterThan(25);
      }
  });
});

describe("weather nobody has a picture of yet", () => {
  const alert = (event: string) => ({ event, geometry: { type: "Polygon", coordinates: [[[-90, 45], [-89, 45], [-89, 46], [-90, 45]]] } }) as unknown as WeatherAlert;
  it("is where warnings and tracked storms are", () => {
    const { rings, spots } = weatherOf([alert("Snow Squall Warning"), alert("Winter Storm Watch")], [{ lat: 45, lon: -90 }]);
    expect(rings).toHaveLength(1);
    expect(rings[0]!.points[0]).toEqual([spots[0]!.x, spots[0]!.y]);
    // 45 km there, in pixels of the picture's 512.
    expect(spots[0]!.reach).toBeCloseTo((45 / (40_075 * Math.SQRT1_2 * (RIGHT - LEFT))) * 512, 1);
  });
});

describe("the lines of warnings and watches", () => {
  /** The same as in the web's rules for readable text: 1 is no contrast. */
  const contrast = (a: Rgb, b: Rgb) => {
    const [x, y] = [a, b].map((c) => 0.2126 * linear(c[0]) + 0.7152 * linear(c[1]) + 0.0722 * linear(c[2])).sort((p, q) => q - p) as [number, number];
    return (x + 0.05) / (y + 0.05);
  };
  const lines = Object.entries(HAZARD_COLORS).map(([event, color]) => [event, hex(color)] as const);
  it.each(Object.entries(PLACES))("are as clear as on the plain dark map: %s", (what, on) => {
    const ground = groundOf(LOOKS.dark, on);
    // UnderWarnings (living-layer) lays today's land under every line.
    const under = each((i) => mix(ground[i]!, TODAY.dark[i]!, 0.95));
    const share = lines.map(([, c]) => contrast(c, under) / contrast(c, TODAY.dark));
    say(what, "least share of today's contrast", Math.min(...share).toFixed(2), "without the band", Math.min(...lines.map(([, c]) => contrast(c, ground) / contrast(c, TODAY.dark))).toFixed(2));
    expect(Math.min(...share)).toBeGreaterThan(0.9);
  });
  it.each(["light", "streets"] as const)("are as clear on the %s map", (name) => {
    for (const on of [{}, { snow: 1 }, { thin: 1 }]) {
      const share = lines.map(([, c]) => contrast(c, groundOf(LOOKS[name], on)) / contrast(c, TODAY[name]));
      say(name, on, "least share", Math.min(...share).toFixed(2));
      expect(Math.min(...share)).toBeGreaterThan(0.85);
    }
  });
});

describe("light looks", () => {
  it("have no night, no rain and no lights, and load nothing for them", () => {
    for (const name of ["light", "streets"] as const) {
      expect(LOOKS[name].light).toBeNull();
      expect(LOOKS[name].parts).toEqual(["home", "relief", "snow"]);
      expect(snowColor(name, 0.9, 1)).toBe(snowColor(name, 0.9, 0));
    }
  });
  it("have three steps of snow one can tell apart in the key, on the dark one too", () => {
    const steps = [90, 155, 225].map((v) => snowColor("dark", v / 255, 1).match(/\d+/g)!.map((c) => Number(c) / 255) as Rgb);
    expect(apart(steps[0]!, steps[1]!, "usual")).toBeGreaterThan(3);
    expect(apart(steps[1]!, steps[2]!, "usual")).toBeGreaterThan(3);
  });
});

describe("the shaders", () => {
  it("name everything once, and get every number of the looks", () => {
    for (const [name, source] of Object.entries({ ...SHADERS, AROUND_IT, CELLS, CHANGE, AGAIN })) {
      const names = [...source.matchAll(/^uniform \w+ (\w+);/gm)].map((m) => m[1]!);
      expect(new Set(names).size, name).toBe(names.length);
      expect(source, name).not.toContain("undefined");
      const values = name === "LAND" ? LOOKS.dark.land : name === "LIGHT" ? LOOKS.dark.light! : {};
      for (const key of Object.keys(values)) expect(names, name).toContain(`u_${key}`);
    }
  });
});

describe("the pieces", () => {
  it("load a few at a time, once, and the far ones go", async () => {
    vi.stubGlobal("window", undefined);
    const { PieceLoader } = await import("./client");
    const asked: string[] = [];
    const given: [string, boolean][] = [];
    const image = { close: () => {} } as ImageBitmap;
    const loader = new PieceLoader(["relief", "lights"], (kind, piece) => `${kind}-${piece}`, (key, i) => given.push([key, !!i]), async (url) => (asked.push(url), url === "lights-1-1" ? null : image));
    loader.want(["0-0", "1-1"]);
    await vi.waitFor(() => expect(asked).toHaveLength(4));
    loader.want(["0-0", "1-1"]);
    await Promise.resolve();
    expect(asked).toHaveLength(4);
    expect(given.map(([k]) => k).sort()).toEqual(["lights/0-0", "relief/0-0", "relief/1-1"]);
    loader.stop();
    expect(given.filter(([, there]) => !there)).toHaveLength(4);
    vi.unstubAllGlobals();
  });
});
