import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "../api/types";
import { translator } from "../i18n";
import "../i18n/all";
import { mercatorY } from "../geo";
import { airFormat, COVERED_BELOW, layoutAir, type AirLayout, type AirShape } from "./layout";
import { cleanLook, DEFAULT_LOOK } from "./look";
import { leadView, type Point } from "./map-layout";
import { airMarks } from "./marks";
import { airModel, type AirInput } from "./model";

/** Letters about as wide as Geist's: narrow i and l, wide M and W, heavier is wider. */
const measure = (text: string, size: number, weight: number) => [...text].reduce((w, c) => w + (/[ilI.,'|:]/.test(c) ? 0.27 : /[MWmw%]/.test(c) ? 0.86 : /[A-Z]/.test(c) ? 0.68 : c === " " ? 0.25 : 0.57), 0) * size * (0.92 + weight / 6000);

const en = translator("en");
const es = translator("es");
const NOW = Date.parse("2019-05-17T22:40:00Z");
const alert = (p: Partial<WeatherAlert> = {}): WeatherAlert =>
  ({ id: "t", event: "Tornado Warning", tags: [], hazards: {}, color: "#ff0000", rank: 9, areaDesc: "Red Willow, NE; Hitchcock, NE", description: "", sent: "2019-05-17T22:24:00Z", expires: "2019-05-17T23:00:00Z", ends: null, ...p }) as WeatherAlert;
const MANY = "* Locations impacted include...\nNitro, Winfield, Eleanor, Rand, Elkview, Clendenin, Buffalo, Poca, Bancroft, Marmet, Belle, Dunbar and Institute.\n";
const severe = alert({ id: "s", event: "Severe Thunderstorm Warning", hazards: { maxWind: "70 MPH", maxHail: "2.75" } as WeatherAlert["hazards"], description: MANY, areaDesc: "Putnam, WV; Kanawha, WV; Gallia, OH" });
const warnings = [alert(), severe, ...Array.from({ length: 118 }, (_, i) => ({ ...severe, id: `s${i}` })), ...Array.from({ length: 24 }, (_, i) => alert({ id: `f${i}`, event: "Flash Flood Warning", tags: i ? [] : ["FLASH FLOOD EMERGENCY"], description: MANY }))];

const input = (p: Partial<AirInput> = {}): AirInput => ({
  t: en,
  timeZone: "America/Chicago",
  now: NOW,
  dark: false,
  sign: "replay",
  station: { name: "Storm Central", tagline: "Radar and warnings", accent: "#1d3055" },
  parts: { bug: true, clock: true, counts: true, lower: true, ticker: true },
  look: DEFAULT_LOOK,
  radar: { family: "reflectivity", tileUrl: null, frame: { time: Date.parse("2019-05-17T22:35:00Z"), kind: "radar" }, frames: [] },
  warnings,
  state: "ready",
  lead: alert(),
  place: "Culbertson, NE",
  nearby: { warnings: 1, other: null, all: true, covered: true },
  turn: 1,
  ...p,
});
const FOUR_KINDS = [...warnings, ...Array.from({ length: 12 }, (_, i) => alert({ id: `e${i}`, event: "Extreme Wind Warning" }))];
const HOURS = [{ time: Date.parse("2019-05-17T22:35:00Z"), kind: "radar" }, { time: Date.parse("2019-05-18T03:00:00Z"), kind: "forecast" }] as const;
const LATER = { family: "reflectivity", tileUrl: null, frame: HOURS[1], frames: [...HOURS] } satisfies AirInput["radar"];
const ALL = { bug: true, clock: true, counts: true, lower: true, ticker: true };
const NONE = { bug: false, clock: false, counts: false, lower: false, ticker: false };
const LONG_STATION = { name: "Southwest Nebraska Storm Watch Network 1", tagline: "Weather for the whole valley, day and night", accent: "#e5162b" };
const quiet: Partial<AirInput> = { warnings: [], lead: null, sign: "live", nearby: { warnings: 0, other: null, all: true, covered: true } };

const windsor = alert({ id: "eccc-ON-w", source: "eccc", event: "Tornado Warning", severity: "Extreme", color: "#dc2626", areaDesc: "Windsor - Essex - Chatham-Kent", geometry: null, description: "" });
const border: Partial<AirInput> = { ...quiet, place: "Detroit, MI", nearby: { ...quiet.nearby!, across: windsor } };

const CASES: Record<string, Partial<AirInput>> = {
  "a red warning across the border": border,
  "the same in Spanish, beside a long name and an own box": { ...border, t: es, place: "Rancho Santa Margarita y Las Flores, CA", look: cleanLook({ lowerSize: "l" }) },
  "a tornado warning": {},
  "a severe storm with 13 towns and a long station name": { lead: severe, station: LONG_STATION },
  "the same in Spanish": { t: es, lead: severe, station: LONG_STATION },
  "a flash flood emergency in Spanish": { t: es, lead: warnings.at(-24)! },
  "a dangerous severe storm in Spanish": { t: es, lead: { ...severe, tags: ["PDS"] } },
  "a warning for another day": { lead: alert({ event: "Excessive Heat Warning", ends: "2019-05-20T01:00:00Z", color: "#c71585" }) },
  "a warning until midnight tonight": { lead: { ...severe, ends: "2019-05-18T05:00:00Z", expires: "2019-05-18T05:00:00Z" } },
  "a warning until midnight on another day, in Spanish": { t: es, lead: alert({ event: "Excessive Heat Warning", ends: "2019-05-23T05:00:00Z", color: "#c71585" }) },
  "paused, large ticker": { sign: "paused", look: cleanLook({ tickerLarge: true, tickerLabel: "WEATHER ALERTS NOW", tickerCodes: true }) },
  "a forecast somebody picked": { sign: "paused", radar: LATER },
  "a forecast that's held, in Spanish, with the clock off": { t: es, sign: "held", radar: LATER, parts: { ...ALL, clock: false } },
  "a ticker that runs": { look: cleanLook({ tickerMode: "scroll", tickerMessage: "drycreek.example | Stay safe" }) },
  "no warning picked": { lead: null },
  "no warning picked, long names, Spanish": { t: es, lead: null, station: LONG_STATION, place: "Rancho Santa Margarita y Las Flores, CA" },
  "a quiet day": quiet,
  "a quiet day with a long message": { ...quiet, station: LONG_STATION, look: cleanLook({ tickerMessage: "Tune in every evening at six for the full forecast from the storm center, and stay safe out there tonight" }) },
  "own words": { ...quiet, look: cleanLook({ lowerTitle: "Severe weather coverage with the whole Storm Watch team tonight", lowerSubtitle: "Live from the storm center with Dana Reeve and the crew in the field, all evening", lowerSize: "l" }) },
  "own words, narrow and round": { ...quiet, look: cleanLook({ lowerTitle: "Severe weather coverage", lowerCompact: true, lowerSquare: false, lowerOpacity: 0.5 }) },
  "four kinds of warnings at once": { warnings: FOUR_KINDS },
  "four kinds in Spanish with a long station name": { t: es, warnings: FOUR_KINDS, station: LONG_STATION },
  "couldn't load": { ...quiet, state: "failed" },
  "only the radar": { ...quiet, parts: NONE },
  "only the warning": { parts: { ...NONE, lower: true } },
  "layers with credits of their own": { credits: ["© CARTO, © OpenStreetMap contributors", "GOES imagery: NASA GIBS / NOAA", "Imagery: Sentinel-2 cloudless 2016 by EOX (contains modified Copernicus Sentinel data 2016), CC BY 4.0"] },
  "Pro panels, which say the radar's time themselves": { radar: null, sign: "live" },
  "Pro panels on a quiet day": { ...quiet, radar: null },
};
const SIZES = { "1920x1080": [1920, 1080], "1280x720": [1280, 720], "1366x768": [1366, 768], "ultrawide": [2560, 1080], "nearly square": [1000, 900], upright: [1080, 1920], phone: [390, 844], "phone on its side": [844, 390], tablet: [768, 1024] } as const;

const flat = (shapes: readonly AirShape[]): AirShape[] => shapes.flatMap((s) => (s.t === "scroll" ? [] : [s]));
const words = (l: AirLayout) => flat(l.shapes).flatMap((s) => (s.t === "text" ? [s] : []));
const draw = (p: Partial<AirInput>, [w, h]: readonly [number, number] | readonly number[], side: "bottom" | "top" = "bottom") => {
  const f = airFormat(w!, h!);
  return layoutAir(airModel(input(p)), f, measure, side);
};

describe("the picture's shape", () => {
  it("is wide or upright by the window, or as asked", () => {
    expect(airFormat(1920, 1080)).toMatchObject({ W: 1920, H: 1080, tall: false, k: 1 });
    expect(airFormat(1280, 720)).toMatchObject({ W: 1920, H: 1080, tall: false });
    expect(airFormat(1080, 1920)).toMatchObject({ W: 1080, H: 1920, tall: true, k: 1 });
  });
  it("is upright beside the buttons of a phone held sideways, large enough to read, with a map under its boxes", () => {
    // Half of 667x375 and 740x360, and what 380 px of buttons leave of 844x390 and 915x412.
    for (const [w, h] of [[333, 375], [370, 360], [464, 390], [535, 412]] as const) {
      const f = airFormat(w, h);
      expect(f.tall).toBe(true);
      expect(f.k).toBeGreaterThan(0.29);
      expect(f.H).toBeGreaterThanOrEqual(1200 - 1);
      const until = layoutAir(airModel(input()), f, measure).parts.find((p) => p.part === "warning")!.box;
      expect(until.y + until.h).toBeLessThan(f.H);
    }
    // A phone's whole screen, a small wide window, and the shapes picked by hand stay as they were.
    expect(airFormat(375, 667)).toMatchObject({ W: 1080, tall: true });
    expect(airFormat(480, 270).tall).toBe(false);
    expect(airFormat(464, 390, "wide").tall).toBe(false);
    expect(airFormat(390, 844)).toMatchObject({ W: 1080, tall: true });
    // A window that's neither gets a longer side, never smaller letters than its narrow side allows.
    const square = airFormat(1000, 900);
    expect(square.tall).toBe(false);
    expect(square.W).toBeCloseTo(1920);
    expect(square.H).toBeGreaterThan(1080);
    expect(airFormat(1920, 1080, "tall").tall).toBe(true);
  });
});

describe("on a phone, whose clock lies over the picture", () => {
  it("starts below the clock, whatever is on it", () => {
    const f = { ...airFormat(412, 915), clear: 52 / (412 / 1080) };
    for (const [name, p] of Object.entries(CASES)) {
      const l = layoutAir(airModel(input(p)), f, measure);
      for (const w of words(l)) if (w.y < f.H / 2) expect(w.y - w.size * 0.75, `${name}: ${w.text}`).toBeGreaterThanOrEqual(f.clear - 1);
      expect(l.free.h, name).toBeGreaterThan(200);
    }
  });

  it("stays as it was where no clock is", () => {
    for (const p of Object.values(CASES)) expect(layoutAir(airModel(input(p)), { ...airFormat(1080, 1920), clear: 0 }, measure)).toEqual(draw(p, [1080, 1920]));
  });
});

describe("on a phone held sideways, whose camera and round corners reach into the picture", () => {
  // The whole screen of three phones, and what the buttons leave of the first. In window pixels.
  const PHONES = [[844, 390, 47, 47, 21], [932, 430, 59, 59, 21], [740, 360, 0, 48, 0], [464, 390, 59, 0, 21], [390, 844, 0, 0, 34]] as const;
  const at = (p: Partial<AirInput>, [w, h, left, right, bottom]: (typeof PHONES)[number], side: "bottom" | "top") => {
    const f = airFormat(w, h);
    const inset = { left: left / f.k, right: right / f.k, bottom: bottom / f.k };
    return { inset, l: layoutAir(airModel(input(p)), { ...f, inset }, measure, side), plain: layoutAir(airModel(input(p)), f, measure, side) };
  };
  it("says nothing under them, and its surfaces still reach the edge", () => {
    for (const [name, p] of Object.entries(CASES))
      for (const phone of PHONES)
        for (const side of ["bottom", "top"] as const) {
          const { inset, l, plain } = at(p, phone, side);
          const which = `${name}, ${phone.join(" ")}, ${side}`;
          for (const s of l.shapes) {
            if (s.t === "rect") continue;
            const w = s.t === "text" || s.t === "scroll" ? s.w : s.size;
            expect(s.x, which).toBeGreaterThanOrEqual(inset.left - 1);
            expect(s.x + w, which).toBeLessThanOrEqual(l.W - inset.right + 1);
            if (s.t === "text") expect(s.y + s.size * 0.2, which).toBeLessThanOrEqual(l.H - inset.bottom + 3);
          }
          const edges = (a: AirLayout) => (["left", "right", "bottom"] as const).map((k) => a.shapes.some((s) => s.t === "rect" && (k === "left" ? s.x <= 0 : k === "right" ? s.x + s.w >= a.W - 1 : s.y + s.h >= a.H - 1)));
          expect(edges(l), which).toEqual(edges(plain));
          expect([l.W, l.H]).toEqual([plain.W, plain.H]);
        }
  });
  it("is the very same picture where nothing reaches in", () => {
    for (const p of Object.values(CASES))
      for (const wh of Object.values(SIZES)) expect(layoutAir(airModel(input(p)), { ...airFormat(wh[0], wh[1]), inset: { left: 0, right: 0, bottom: 0 } }, measure)).toEqual(draw(p, wh));
  });
});

describe("a warning across the border", () => {
  const rows = (p: Partial<AirInput>, wh: readonly [number, number]) => {
    const by = new Map<number, string[]>();
    const all = words(draw(p, wh));
    const from = all.findIndex((w) => /No warnings for/.test(w.text));
    for (const w of all.slice(from)) by.set(w.y, [...(by.get(w.y) ?? []), w.text]);
    return [...by.values()].map((r) => r.join(" "));
  };
  it("comes after the place's own words, on the same line where there's room", () => {
    expect(rows(border, [1920, 1080])[0]).toBe("No warnings for Detroit. Across the border: red, Tornado Warning, Windsor, Ontario");
  });
  it("breaks before the radar's card", () => {
    for (const wh of [[1920, 1080], [1366, 768], [1000, 900]] as const) {
      const tick = { ...border, warnings };
      const l = draw(tick, wh);
      const at = (part: string) => l.parts.find((p) => p.part === part)!.box;
      expect(at("place").x + at("place").w).toBeLessThanOrEqual(at("radar").x);
      expect(rows(tick, wh).slice(0, 2)).toEqual(["No warnings for Detroit", "Across the border: red, Tornado Warning, Windsor, Ontario"]);
    }
  });
  it("has lines of its own on an upright picture", () => {
    const l = rows(border, [390, 844]);
    expect(l[0]).toBe("No warnings for Detroit");
    expect(l.slice(1, 3).join(" ")).toContain("Across the border: red, Tornado Warning, Windsor, Ontario");
  });
});

describe("what fits where", () => {
  for (const [size, wh] of Object.entries(SIZES)) {
    it(`keeps every word inside the picture and off the others, ${size}`, () => {
      for (const [name, p] of Object.entries(CASES)) {
        for (const side of ["bottom", "top"] as const) {
          const l = draw(p, wh, side);
          const all = words(l);
          for (const s of all) {
            expect(s.x, `${name}: ${s.text}`).toBeGreaterThanOrEqual(0);
            expect(s.x + s.w, `${name}: ${s.text}`).toBeLessThanOrEqual(l.W + 0.5);
            expect(s.y, `${name}: ${s.text}`).toBeLessThanOrEqual(l.H);
            expect(s.y - s.size * 0.75, `${name}: ${s.text}`).toBeGreaterThanOrEqual(0);
          }
          // The counts keep to their own part of the strip, with some air before the next.
          const counts = l.parts.find((x) => x.part === "counts")?.box;
          const said = airModel(input(p)).counts?.items.flatMap((c) => c.runs.map((r) => r.text)) ?? [];
          if (counts) for (const s of all.filter((x) => said.includes(x.text) && x.x >= counts.x)) expect(s.x + s.w, `${name}: ${s.text} in its part`).toBeLessThanOrEqual(counts.x + counts.w - 12);
          // No two words lie over each other.
          for (const [i, a] of all.entries())
            for (const b of all.slice(i + 1)) {
              const across = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
              const down = Math.min(a.y, b.y) - Math.max(a.y - a.size * 0.7, b.y - b.size * 0.7);
              expect(across > 1 && down > 1, `${name}, ${side}: "${a.text}" over "${b.text}"`).toBe(false);
            }
        }
      }
    });
  }

  it("never lets the end, the counts, the radar's time or the date of a replay give way", () => {
    for (const wh of Object.values(SIZES))
      for (const [name, p] of Object.entries(CASES)) {
        const m = airModel(input(p));
        const l = draw(p, wh);
        const text = words(l)
          .map((s) => s.text)
          .join(" ");
        if (m.radar) expect(text, name).toContain(m.radar.label);
        if (m.lead?.until?.time) for (const part of m.lead.until.time.split(" ")) expect(text, name).toContain(part);
        if (m.lead?.left) expect(text, name).toContain(m.lead.left);
        for (const c of m.counts?.items ?? []) for (const r of c.runs) expect(text, name).toContain(r.text);
        if (m.sign) expect(text, name).toContain(`${m.sign.word} ${m.sign.detail}`.trim());
        expect(text, name).toContain(m.credit);
      }
  });

  it("lets the station's tag line go first, then makes its name smaller, then takes a second line", () => {
    const plate = (name: string, tagline: string) => {
      const all = words(draw({ station: { name, tagline, accent: "#1d3055" } }, [1920, 1080]));
      return { sizes: all.filter((s) => name.includes(s.text) && s.text.length > 3).map((s) => s.size), tag: all.some((s) => s.text === tagline) };
    };
    expect(plate("Storm Central", "Radar and warnings")).toEqual({ sizes: [38], tag: true });
    expect(plate("Storm Central", "Weather for the whole valley, day and night").tag).toBe(false);
    expect(plate("Southwest Nebraska Storm Watch Network 1", "Weather")).toEqual({ sizes: [32, 32], tag: false });
  });

  it("puts the whole list of towns on two lines before it leaves any out, where a long name needs the height anyway", () => {
    const three = { ...severe, description: "* Locations impacted include...\nCharleston, Summersville and Fayetteville.\n", areaDesc: "Kanawha, WV" };
    const text = words(draw({ lead: three }, [1920, 1080])).map((s) => s.text);
    expect(text.join(" ")).toContain("Charleston, Summersville and Fayetteville, West Virginia");
    // A short name moves its end time for them too, but keeps it beside the name when they fit anyway.
    const flood = (areaDesc: string) => words(draw({ lead: alert({ event: "Flash Flood Warning", areaDesc }) }, [1920, 1080])).map((s) => s.text);
    expect(flood("Randolph, WV; Pocahontas, WV; Upshur, WV; Barbour, WV").join(" ")).toContain("Randolph, Pocahontas, Upshur and Barbour Counties, West Virginia");
    expect(flood("Randolph, WV; Pocahontas, WV; Upshur, WV; Barbour, WV")).toContain("Until 6:00 PM");
    expect(flood("Randolph, WV")).toContain("Until");
  });

  it("names every part a click can be about, and what the words cover", () => {
    const l = draw({}, [1920, 1080]);
    expect(l.parts.map((p) => p.part).sort()).toEqual(["clock", "counts", "credit", "radar", "sign", "station", "ticker", "warning"]);
    // The words' boxes and the free part of the map don't touch.
    for (const r of l.taken) expect(r.y >= l.free.y + l.free.h || r.y + r.h <= l.free.y || r.x >= l.free.x + l.free.w || r.x + r.w <= l.free.x, JSON.stringify(r)).toBe(true);
    expect(l.free.h).toBeGreaterThan(420);
  });

  it("keeps the map and its credit where they are when a sign comes", () => {
    for (const wh of [[1920, 1080], [1920, 1200], [1080, 1920]] as const) {
      const [live, held] = [draw({ sign: "live" }, wh), draw({ sign: "held" }, wh)];
      expect(held.free, String(wh)).toEqual(live.free);
      expect(held.parts.find((p) => p.part === "credit")).toEqual(live.parts.find((p) => p.part === "credit"));
      const sign = held.parts.find((p) => p.part === "sign")!.box;
      expect(live.taken.some((r) => r.x <= sign.x && r.x + r.w >= sign.x + sign.w && r.y <= sign.y && r.y + r.h >= sign.y + sign.h)).toBe(true);
    }
  });

  it("says FORECAST so large that it's read on a phone, wherever the picture is watched, and leaves the map where it is", () => {
    for (const t of [en, es])
      for (const side of ["bottom", "top"] as const)
        for (const wh of [[1920, 1080], [1080, 1920]] as const) {
          const l = draw({ t, sign: "paused", radar: LATER }, wh, side);
          const s = words(l).find((x) => x.text === t("FORECAST"))!;
          // A phone held upright is 360 pixels wide, and shows the whole picture's width.
          expect((s.size * 360) / wh[0], `${wh} ${side}`).toBeGreaterThanOrEqual(14);
          expect(l.free).toEqual(draw({ t, sign: "live", radar: { ...LATER, frame: HOURS[0] } }, wh, side).free);
        }
  });

  it("moves the box to the top and frees the map under it", () => {
    const l = draw({}, [1920, 1080], "top");
    const box = l.parts.find((p) => p.part === "warning")!.box;
    expect(box.y).toBe(0);
    expect(l.free.y).toBeGreaterThan(box.h);
    expect(l.parts.find((p) => p.part === "sign")!.box.y).toBe(box.h);
    // The strip stays where it is.
    expect(l.parts.find((p) => p.part === "station")!.box.y).toBeGreaterThan(900);
  });

  it("keeps the words off the foot of an upright picture, where short-video apps put theirs", () => {
    for (const p of Object.values(CASES)) for (const s of words(draw(p, [1080, 1920]))) expect(s.y).toBeLessThan(1920 * (1 - COVERED_BELOW));
  });

  it("leaves room for our estimate's tag beside the warning of an upright picture, in both languages", () => {
    const [W, H] = [1080, 1920];
    const ring: [number, number][] = [[-100.87, 40.01], [-100.99, 40.08], [-100.76, 40.33], [-100.54, 40.2], [-100.87, 40.01]];
    const area = { type: "Polygon" as const, coordinates: [ring] };
    for (const t of [en, es]) {
      // (Its own advice: that beside a flash flood warning for the same county is longer.)
      const { free, taken } = draw({ t, warnings: warnings.filter((w) => w.event !== "Flash Flood Warning") }, [W, H]);
      const v = leadView({ area, free, width: W, height: H })!;
      const px = 512 * 2 ** v.zoom;
      const y = (lat: number) => (-mercatorY(lat) / (2 * Math.PI)) * px;
      const project = (p: { lat: number; lon: number }): Point => [((p.lon - v.center.lon) / 360) * px + W / 2, y(p.lat) - y(v.center.lat) + H / 2];
      const outline = ring.map(([lon, lat]) => project({ lon, lat }));
      const place = { name: "Culbertson", lat: 40.23, lon: -100.84 };
      const texts = [t("Storm near {place}", { place: place.name }), t("about {time}, our estimate", { time: t === es ? "las 5:48 p.m." : "5:48 PM" })] as const;
      const { estimate } = airMarks({ W, H, taken, floor: H * (1 - COVERED_BELOW), area, outline, others: [], place, towns: [], named: [], small: false, estimate: { from: { lat: 40.12, lon: -100.93 }, to: place, texts }, scale: 1.08, project, measure });
      const { tag } = estimate!;
      expect(tag.y + tag.h).toBeLessThan(H * (1 - COVERED_BELOW));
      for (let i = 0; i < 4; i++) {
        const [a, b] = [outline[i]!, outline[i + 1]!];
        for (let k = 0; k <= 50; k++) {
          const at: Point = [a[0] + ((b[0] - a[0]) * k) / 50, a[1] + ((b[1] - a[1]) * k) / 50];
          expect(at[0] > tag.x && at[0] < tag.x + tag.w && at[1] > tag.y && at[1] < tag.y + tag.h, texts[1]).toBe(false);
        }
      }
    }
  });

  it("keeps the station and the radar's time in one row of an upright picture with smaller letters first", () => {
    const rows = (time: string, station = {}) => {
      const frame = { time: Date.parse(time), kind: "radar" as const, approximate: true };
      const l = draw({ radar: { family: "reflectivity", tileUrl: null, frame, frames: [frame] }, station: { ...input().station, ...station } }, [1080, 1920]);
      return new Set(l.parts.filter((p) => p.part === "station" || p.part === "radar").map((p) => p.box.y)).size;
    };
    // "Radar ~5:35 PM  55 min ago"
    expect(rows("2019-05-17T21:45:00Z")).toBe(1);
    expect(rows("2019-05-17T21:45:00Z", LONG_STATION)).toBe(2);
  });

  it("leaves most of the map free on a quiet day", () => {
    const share = (l: AirLayout) => l.taken.reduce((sum, r) => sum + r.w * r.h, 0) / (l.W * l.H);
    expect(share(draw(quiet, [1920, 1080]))).toBeLessThan(0.12);
    expect(share(draw({}, [1920, 1080]))).toBeLessThan(0.45);
  });

  it("stands still while the loop runs", () => {
    const frames = [9, 10, 11, 12].map((h) => ({ time: Date.parse(`2019-05-17T${h + 5}:35:00Z`), kind: "radar" as const }));
    const boxes = frames.map((frame) => draw({ ...quiet, radar: { family: "reflectivity", tileUrl: null, frame, frames } }, [1920, 1080]).parts.map((p) => [p.part, Math.round(p.box.x), Math.round(p.box.w)]));
    for (const b of boxes) expect(b).toEqual(boxes[0]);
  });
});
