import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../api/http";
import { MAX_AVIATION_TILES, parseTileBox, snapToTiles, tilesIn } from "../aviation";
import {
  advisoryHazard,
  advisoryRing,
  apiTime,
  aviationAdvisoriesFeed,
  aviationAirportFeed,
  aviationMetarsFeed,
  aviationNowFeed,
  parseAirport,
  heatIn,
  parseAirportsNow,
  parseAirSigmets,
  parseGairmets,
  parseMetarRows,
  type Past,
} from "./aviation";
import { setUpstreamTransport } from "./upstream";

/*
 * Shapes of aviationweather.gov's Data API (api/data, format=json), from its
 * OpenAPI docs and sample responses. The sandbox these tests were written in
 * couldn't reach the live API, so check against it when you can:
 *   curl -A "StormCentral/…" "https://aviationweather.gov/api/data/metar?format=json&bbox=30,-100,40,-90"
 */
const NOW = Date.parse("2026-10-20T18:10:00Z");
const s = (iso: string) => Date.parse(iso) / 1000;

const metar = (over: Record<string, unknown> = {}) => ({
  icaoId: "KOKC",
  receiptTime: "2026-10-20T17:56:12.345Z",
  obsTime: s("2026-10-20T17:52:00Z"),
  reportTime: "2026-10-20T18:00:00.000Z",
  temp: 22.8,
  dewp: 10.6,
  wdir: 180,
  wspd: 12,
  wgst: 20,
  visib: "10+",
  altim: 1015.2,
  slp: 1014.1,
  qcField: 4,
  wxString: null,
  metarType: "METAR",
  rawOb: "METAR KOKC 201752Z 18012G20KT 10SM FEW250 23/11 A2998 RMK AO2 SLP141 T02280106",
  mostRecent: 1,
  lat: 35.3889,
  lon: -97.6006,
  elev: 397,
  prior: 1,
  name: "Oklahoma City/Will Rogers Wld, OK, US",
  clouds: [{ cover: "FEW", base: 25000 }],
  fltCat: "VFR",
  ...over,
});

describe("parseMetarRows", () => {
  it("keeps id, position and the category worked out from the report", () => {
    expect(parseMetarRows([metar()], NOW)).toEqual([["KOKC", 35.389, -97.601, "VFR"]]);
    // The report itself wins over the API's own field…
    const ifr = metar({ rawOb: "METAR KOKC 201752Z 18012KT 2SM BR OVC007 15/14 A2998", fltCat: "VFR" });
    expect(parseMetarRows([ifr], NOW)[0]![3]).toBe("IFR");
    // …which stands in when the report can't be read.
    expect(parseMetarRows([metar({ rawOb: "garbled", fltCat: "MVFR" })], NOW)[0]![3]).toBe("MVFR");
    expect(parseMetarRows([metar({ rawOb: "garbled", fltCat: "XX" })], NOW)[0]![3]).toBeNull();
  });

  it("keeps each airport's newest report and drops stale ones", () => {
    const older = metar({ obsTime: s("2026-10-20T16:52:00Z"), rawOb: "METAR KOKC 201652Z 18010KT 1/2SM FG VV002 15/15 A2998" });
    expect(parseMetarRows([older, metar()], NOW)).toEqual([["KOKC", 35.389, -97.601, "VFR"]]);
    expect(parseMetarRows([metar({ obsTime: s("2026-10-20T12:52:00Z") })], NOW)).toEqual([]);
  });

  it("skips rows without an id or position, and anything that isn't a list", () => {
    expect(parseMetarRows([metar({ icaoId: "" }), metar({ lat: null }), null, "x"], NOW)).toEqual([]);
    expect(parseMetarRows({ error: "x" }, NOW)).toEqual([]);
  });
});

describe("parseAirportsNow", () => {
  const falls = (weather: string, remarks = "AO2") => parseAirportsNow([metar({ rawOb: `METAR KOKC 201752Z 18012KT 2SM ${weather} OVC011 00/M01 A2998 RMK ${remarks}` })], NOW).map((a) => a.falls);
  it("keeps what falls, of airports whose sensor tells", () => {
    expect([falls("-SN BR"), falls("-FZRA SN"), falls("BR"), falls("VCSH"), falls("BLSN"), falls("VCTS"), falls("UP")]).toEqual([["-SN"], ["-FZRA SN"], [""], [""], [""], [""], ["UP"]]);
    // Thunder without rain is told as well, and the two in one that some stations send.
    expect([falls("TS"), falls("-TSFZRA BR"), falls("-VCTSRA")]).toEqual([["TS"], ["-TSFZRA"], ["-VCTSRA"]]);
    // It began and ended in the hour before: that's behind "RMK".
    expect(falls("BR", "AO2 SNB05E32")).toEqual([""]);
    expect([falls("-SN", "AO1"), falls("", "AO2 PWINO"), falls("-SN", "")]).toEqual([[], [], []]);
    // Air bases write AO2A where somebody looks after the sensor.
    expect(falls("-SN", "AO2A SLP807")).toEqual(["-SN"]);
  });
  it("knows whether it goes on, by the report before that is 20 to 75 minutes older", () => {
    const one = (minutes: number, weather: string) => metar({ obsTime: NOW / 1000 - minutes * 60, rawOb: `METAR KOKC 201752Z 18012KT ${weather} 00/M01 A2998 RMK AO2` });
    const [snow, dry, broken] = ["2SM -SN OVC011", "10SM OVC011", "10SM -SN CLR"];
    const goesOn = (...rows: [number, string][]) => parseAirportsNow(rows.map(([m, w]) => one(m, w)), NOW).map((a) => a.goesOn ?? false);
    expect([goesOn([5, snow]), goesOn([5, snow], [65, snow]), goesOn([65, snow], [5, snow]), goesOn([5, snow], [65, dry]), goesOn([5, dry], [65, snow])]).toEqual([[false], [true], [true], [false], [false]]);
    // One a few minutes older says nothing, the one before it does; and none from longer ago or from a broken sensor.
    expect([goesOn([5, snow], [24, snow]), goesOn([5, snow], [10, dry], [65, snow]), goesOn([5, snow], [30, dry], [65, snow]), goesOn([5, snow], [81, snow]), goesOn([5, snow], [65, broken])]).toEqual([[false], [true], [false], [false], [false]]);
    // Our server gets only the newest of each, one after the other, and the same one again and again.
    const past: Past = new Map();
    const step = (at: number, weather: string) => parseAirportsNow([metar({ obsTime: (NOW + at * 60_000) / 1000, rawOb: one(0, weather).rawOb })], NOW + at * 60_000 + 60_000, past)[0]!.goesOn ?? false;
    expect([step(0, snow), step(0, snow), step(60, snow), step(60, snow), step(120, dry), step(180, snow)]).toEqual([false, false, true, true, false, false]);
    expect(past.get("KOKC")!.length).toBeLessThanOrEqual(8);
  });
  it("takes no height that stands in feet: the town's own airport would lie on a mountain", () => {
    const at = (icaoId: string, elev: number) => parseAirportsNow([metar({ icaoId, elev, rawOb: `METAR ${icaoId} 201752Z AUTO 18012KT 2SM -SN OVC011 00/M01 A2998 RMK AO2` })], NOW)[0]?.elevM;
    expect([at("KBFZ", 1032), at("KGAD", 173)]).toEqual([undefined, 173]);
  });
  it("leaves out rain and snow from a clear sky or from a station that can't see, which are broken sensors", () => {
    const at = (rawOb: string) => parseAirportsNow([metar({ rawOb })], NOW).map((a) => a.falls);
    // K1JW and K0R0 on December 28, 2026: the same for hours, among dry neighbours.
    expect(at("METAR K1JW 281255Z AUTO 29008KT M -PL CLR M05/M10 A3021 RMK AO2 SLP253 P0000 T10501104 RVRNO $")).toEqual([]);
    expect(at("METAR K0R0 281255Z AUTO 00000KT 2SM UP BR CLR M02/M02 A3026 RMK AO2")).toEqual([]);
    expect(at("METAR KOKC 281255Z AUTO 00000KT 10SM CLR M02/M02 A3026 RMK AO2")).toEqual([""]);
    expect(at("METAR KOKC 281255Z AUTO 00000KT M1/4SM +SN VV002 M02/M02 A3026 RMK AO2")).toEqual(["+SN"]);
    // Freezing rain is always told: although nobody can say how far one sees, and under a "clear" sky (Jackson, Kentucky,
    // January 25, 2026, in the middle of an ice storm).
    expect(at("METAR KOKC 281255Z AUTO 00000KT FZRA OVC004 M02/M02 A3026 RMK AO2")).toEqual(["FZRA"]);
    expect(at("METAR KJKL 251043Z AUTO 03006KT 2SM FZRA BR CLR M02/M03 A2996 RMK AO2 P0015 I1009 T10171028")).toEqual(["FZRA"]);
    // And thunder, which comes from the lightning network.
    expect(at("METAR KMTH 010003Z AUTO VRB03KT 10SM TS CLR 31/23 A2999 RMK AO2 LTG DSNT NE AND E TSB2357")).toEqual(["TS"]);
    // An older report doesn't come back in its place.
    const before = metar({ obsTime: s("2026-10-20T16:52:00Z"), rawOb: "METAR KOKC 201652Z 18010KT 2SM -RA OVC011 15/15 A2998 RMK AO2" });
    expect(parseAirportsNow([metar({ rawOb: "METAR KOKC 201752Z AUTO 2SM UP CLR M02/M02 A3026 RMK AO2" }), before], NOW)).toEqual([]);
  });
  it("has the height, and no name for a missile site called Mike, which is no airport either", () => {
    expect(parseAirportsNow([metar({ icaoId: "K1MM", name: "Mike, MT, US", elev: "1100.4" })], NOW)).toMatchObject([{ id: "K1MM", town: null, station: "", elevM: 1100 }]);
  });
  it("has the sky by its most clouded layer, and says where only a machine looked", () => {
    const at = (rawOb: string) => (({ sky, skyLeast }) => [sky, skyLeast])(parseAirportsNow([metar({ rawOb })], NOW)[0]!);
    expect(at("METAR KOKC 201752Z 18012KT 10SM FEW020 BKN250 28/16 A2998 RMK AO2")).toEqual([4, undefined]);
    expect(at("METAR KOKC 201752Z 18012KT 10SM SCT020 OVC080 28/16 A2998 RMK AO2")).toEqual([3, undefined]);
    expect(at("METAR KOKC 201752Z AUTO 18012KT 10SM SCT020 28/16 A2998 RMK AO2")).toEqual([2, true]);
    expect(at("METAR KOKC 201752Z AUTO 18012KT 10SM OVC020 28/16 A2998 RMK AO2")).toEqual([3, undefined]);
    // Nothing under 12,000 feet, or hidden in fog: nobody knows. What the remarks have isn't the sky now.
    expect(at("METAR KOKC 201752Z 18012KT 10SM CLR 28/16 A2998 RMK AO2 BKN020")).toEqual([undefined, undefined]);
    expect(at("METAR KOKC 201752Z 18012KT 1/4SM FG VV002 16/16 A2998 RMK AO2")).toEqual([undefined, undefined]);
    expect(at("METAR KOKC 201752Z 18012KT 10SM SKC 28/16 A2998 RMK AO2")).toEqual([0, undefined]);
  });
  it("knows when something last fell where nothing does now, for six hours", () => {
    const one = (minutes: number, weather: string) => metar({ obsTime: NOW / 1000 - minutes * 60, rawOb: `METAR KOKC 201752Z 18012KT ${weather} 00/M01 A2998 RMK AO2` });
    const past: Past = new Map();
    const at = (minutes: number, weather: string) => parseAirportsNow([one(minutes, weather)], NOW - minutes * 60_000 + 60_000, past)[0]?.wetAt;
    const [snow, dry] = ["2SM -SN OVC011", "10SM OVC011"];
    expect([at(500, snow), at(440, dry), at(80, dry)]).toEqual([undefined, NOW - 500 * 60_000, undefined]);
    expect([at(65, snow), at(5, dry)]).toEqual([undefined, NOW - 65 * 60_000]);
  });
  it("reads its air to a tenth where the remarks have it", () => {
    // Burlington, December 28, 2026.
    expect(heatIn("METAR KBTV 281954Z 36012KT 2 1/2SM -SN BR FEW007 BKN041 OVC055 01/M01 A3011 RMK AO2 SLP200 P0002 T00061006")).toBe(0.6);
    expect(heatIn("METAR KPBG 281953Z AUTO 35016G23KT 1 1/4SM -SN BR OVC030 01/M01 A3015 RMK AO2 SLP213 P0004 T00061006 $")).toBe(0.6);
    expect(heatIn("METAR KXXX 281953Z AUTO 35016G23KT 1SM -SN BR OVC030 M01/M02 A3015 RMK AO2 T10111022")).toBe(-1.1);
    expect([heatIn("METAR KXXX 281954Z AUTO 01006KT 1/2SM SN OVC004 M03/M05 A3011 RMK AO2"), heatIn("METAR KXXX 281954Z 01006KT 1/2SM SN OVC004 01/ A3011"), heatIn("METAR KXXX 281954Z 01006KT 1/2SM SN OVC004 M00/M01 A3011")]).toEqual([-3, 1, 0]);
    // Tenths that don't fit the degrees are a slip.
    expect([heatIn("METAR KXXX 281954Z 01006KT SN OVC004 03/M01 A3011 RMK AO2 T10061022"), heatIn("METAR KXXX 281954Z 01006KT SN OVC004 A3011 RMK AO2 T10061022")]).toEqual([3, -0.6]);
    // The visibility has a stroke as well.
    expect(heatIn("METAR KXXX 281954Z AUTO 01006KT 1/2SM SN OVC004 A3011 RMK AO2")).toBeUndefined();
  });
  it("keeps each airport's newest report", () => {
    const older = metar({ obsTime: s("2026-10-20T16:52:00Z"), rawOb: "METAR KOKC 201652Z 18010KT 2SM -RA OVC011 15/15 A2998 RMK AO2" });
    // From a day ahead: a clock that's wrong, not the newest.
    const ahead = metar({ obsTime: s("2026-10-21T17:52:00Z"), rawOb: "METAR KOKC 211752Z 18010KT 2SM -FZRA OVC011 M01/M01 A2998 RMK AO2" });
    for (const rows of [[older, metar(), ahead], [ahead, metar(), older]]) expect(parseAirportsNow(rows, NOW)).toEqual([{ id: "KOKC", town: "Oklahoma City", lat: 35.389, lon: -97.601, at: NOW - 18 * 60_000, falls: "", sky: 1, elevM: 397, tempC: 22.8, wetAt: NOW - 78 * 60_000 }]);
  });
});

describe("airport tiles", () => {
  it("grow the view to whole 10° tiles", () => {
    expect(snapToTiles({ west: -98.7, south: 33.1, east: -95.2, north: 37.4 })).toEqual([-100, 30, -90, 40]);
    expect(tilesIn([-100, 30, -80, 40])).toEqual([
      [30, -100],
      [30, -90],
    ]);
  });

  it("refuse views too wide to load, and clamp to the world", () => {
    expect(snapToTiles({ west: -170, south: -60, east: 170, north: 80 })).toBeNull();
    expect(snapToTiles({ west: -200, south: 60, east: -175, north: 95 })).toEqual([-180, 60, -170, 90]);
  });

  it("only accept aligned boxes of a few tiles from clients", () => {
    expect(parseTileBox("-100,30,-90,40")).toEqual([-100, 30, -90, 40]);
    expect(parseTileBox("-101,30,-90,40")).toBeNull();
    expect(parseTileBox("-90,30,-100,40")).toBeNull();
    expect(parseTileBox("-180,-90,180,90")).toBeNull();
    expect(parseTileBox("-100,30,-90")).toBeNull();
    expect(parseTileBox(",30,-90,40")).toBeNull();
    expect(parseTileBox(null)).toBeNull();
    expect(tilesIn(parseTileBox("-130,20,-60,50")!).length).toBeLessThanOrEqual(MAX_AVIATION_TILES);
  });
});

describe("parseAirport", () => {
  const taf = {
    icaoId: "KOKC",
    dbPopTime: "2026-10-20 17:24:10",
    bulletinTime: "2026-10-20 17:20:00",
    issueTime: "2026-10-20T17:20:00.000Z",
    validTimeFrom: s("2026-10-20T18:00:00Z"),
    validTimeTo: s("2026-10-21T18:00:00Z"),
    rawTAF: "TAF KOKC 201720Z 2018/2118 18012G22KT P6SM SCT250 FM210000 17008KT P6SM BKN100",
    mostRecent: 1,
    remarks: "",
    lat: 35.3889,
    lon: -97.6006,
    elev: 397,
    prior: 1,
    name: "Oklahoma City/Will Rogers Wld, OK, US",
    fcsts: [],
  };

  it("keeps the latest METAR and TAF as sent", () => {
    expect(parseAirport("KOKC", [metar()], [taf])).toMatchObject({
      id: "KOKC",
      name: "Oklahoma City/Will Rogers Wld, OK, US",
      lat: 35.3889,
      elevM: 397,
      metar: { raw: metar().rawOb, time: "2026-10-20T17:52:00.000Z" },
      taf: { raw: taf.rawTAF, issued: "2026-10-20T17:20:00.000Z" },
    });
  });

  it("copes with an airport that has no TAF, or nothing at all", () => {
    expect(parseAirport("KOKC", [metar()], []).taf).toBeNull();
    expect(parseAirport("KXYZ", [], [])).toMatchObject({ id: "KXYZ", name: null, metar: null, taf: null });
  });
});

describe("SIGMETs and AIRMETs", () => {
  const coords = [
    { lat: 36.1, lon: -99.2 },
    { lat: 37.3, lon: -96.8 },
    { lat: 35.4, lon: -95.1 },
    { lat: 34.2, lon: -97.9 },
    { lat: 36.1, lon: -99.2 },
  ];
  const conv = {
    airSigmetId: 1234567,
    icaoId: "KKCI",
    receiptTime: "2026-10-20T17:55:00.000Z",
    validTimeFrom: s("2026-10-20T17:55:00Z"),
    validTimeTo: s("2026-10-20T19:55:00Z"),
    airSigmetType: "SIGMET",
    alphaChar: "C",
    hazard: "CONVECTIVE",
    severity: 1,
    altitudeLow1: null,
    altitudeLow2: null,
    altitudeHi1: 45000,
    altitudeHi2: null,
    movementDir: 240,
    movementSpd: 25,
    rawAirSigmet:
      "WSUS32 KKCI 201755\nSIGC\nCONVECTIVE SIGMET 45C\nVALID UNTIL 1955Z\nOK KS\nFROM 30NW END-40SE ICT-30W MLC-30NW ADM-30NW END\nAREA SEV TS MOV FROM 24025KT. TOPS ABV FL450.\nTORNADOES...HAIL TO 2 IN...WIND GUSTS TO 60KT POSS.",
    seriesId: "45C",
    coords,
  };
  const turb = { ...conv, seriesId: "PAPA 2", hazard: "TURB", severity: 4, altitudeLow1: 25000, altitudeHi1: 38000, rawAirSigmet: "SIGMET PAPA 2 VALID UNTIL 2200Z\nSEV TURB BTN FL250 AND FL380." };
  const outlook = { ...conv, airSigmetType: "OUTLOOK" };
  const expired = { ...conv, seriesId: "40C", validTimeTo: s("2026-10-20T17:55:00Z") };

  it("keep current SIGMETs and convective SIGMETs with their outline, tops and text", () => {
    const [c, t, ...rest] = parseAirSigmets([conv, turb, outlook, expired, { ...conv, coords: [{ lat: 1, lon: 1 }] }], NOW);
    expect(rest).toEqual([]);
    expect(c).toMatchObject({ kind: "convective", hazard: "convective", from: "2026-10-20T17:55:00.000Z", to: "2026-10-20T19:55:00.000Z", baseFt: null, topFt: 45000 });
    expect(c!.text).toContain("CONVECTIVE SIGMET 45C");
    expect(c!.ring).toHaveLength(5);
    expect(c!.ring[0]).toEqual([-99.2, 36.1]);
    expect(t).toMatchObject({ kind: "sigmet", hazard: "turbulence", baseFt: 25000, topFt: 38000 });
    expect(c!.id).not.toBe(t!.id);
  });

  it("close an open outline and read coordinates sent as text", () => {
    const ring = advisoryRing([
      { lat: "40.0", lon: "-100.0" },
      { lat: "41.0", lon: "-99.0" },
      { lat: "40.0", lon: "-98.0" },
    ]);
    expect(ring).toEqual([
      [-100, 40],
      [-99, 41],
      [-98, 40],
      [-100, 40],
    ]);
    expect(advisoryRing([{ lat: 1, lon: 1 }, { lat: 1, lon: 1 }, { lat: 2, lon: 2 }])).toBeNull();
    expect(advisoryRing(undefined)).toBeNull();
  });

  it("name the API's hazards", () => {
    expect(advisoryHazard("CONVECTIVE")).toBe("convective");
    expect(advisoryHazard("TURB-HI")).toBe("turbulence");
    expect(advisoryHazard("ICE")).toBe("icing");
    expect(advisoryHazard("IFR")).toBe("ifr");
    expect(advisoryHazard("MTN OBSCN")).toBe("mountain");
    expect(advisoryHazard("MT_OBSC")).toBe("mountain");
    expect(advisoryHazard("SFC_WND")).toBe("wind");
    expect(advisoryHazard("LLWS")).toBe("llws");
    expect(advisoryHazard("ASH")).toBe("ash");
    expect(advisoryHazard("FZLVL")).toBeNull();
    expect(advisoryHazard("M_FZLVL")).toBeNull();
  });

  const gairmet = (over: Record<string, unknown>) => ({
    tag: "1W",
    forecastHour: 0,
    validTime: "2026-10-20T18:00:00Z",
    issueTime: "2026-10-20T14:45:00Z",
    product: "SIERRA",
    hazard: "IFR",
    geometryType: "AREA",
    dueTo: "CIG BLW 010/VIS BLW 3SM BR",
    coords: coords.map((c) => ({ lat: String(c.lat), lon: String(c.lon) })),
    ...over,
  });

  it("keep each G-AIRMET product's snapshot nearest now, areas only", () => {
    const rows = [
      gairmet({}),
      gairmet({ forecastHour: 3, validTime: "2026-10-20T21:00:00Z" }),
      gairmet({ product: "TANGO", hazard: "TURB-HI", dueTo: "", base: "180", top: "390", tag: "2W" }),
      gairmet({ product: "ZULU", hazard: "FZLVL", geometryType: "LINE" }),
      gairmet({ product: "ZULU", hazard: "ICE", base: "FZL", top: "160" }),
    ];
    const out = parseGairmets(rows, NOW);
    expect(out.map((a) => [a.hazard, a.from, a.to])).toEqual([
      ["ifr", "2026-10-20T18:00:00.000Z", "2026-10-20T21:00:00.000Z"],
      ["turbulence", "2026-10-20T18:00:00.000Z", "2026-10-20T21:00:00.000Z"],
      ["icing", "2026-10-20T18:00:00.000Z", "2026-10-20T21:00:00.000Z"],
    ]);
    expect(out[0]).toMatchObject({ kind: "gairmet", text: "SIERRA IFR: CIG BLW 010/VIS BLW 3SM BR" });
    expect(out[1]).toMatchObject({ baseFt: 18000, topFt: 39000, text: "TANGO TURB-HI" });
    expect(out[2]).toMatchObject({ baseFt: null, topFt: 16000 });
  });

  it("reads Unix seconds and ISO times alike", () => {
    expect(apiTime(1792519200)).toBe(1792519200000);
    expect(apiTime("2026-10-20T18:00:00Z")).toBe(Date.parse("2026-10-20T18:00:00Z"));
    expect(apiTime("soon")).toBeNull();
  });
});

describe("aviation feeds", () => {
  // The file with every airport (every-airport.test.ts) can't be had here: the ways without it.
  beforeEach(() => void vi.stubGlobal("fetch", async () => new Response(null, { status: 403 })));
  afterEach(() => {
    vi.unstubAllGlobals();
    setUpstreamTransport(async () => ({}));
  });

  it("reject bad parameters before touching the network", async () => {
    await expect(aviationMetarsFeed.load(new URLSearchParams("bbox=-98.5,33,-95,37"))).rejects.toMatchObject({ status: 400 });
    await expect(aviationMetarsFeed.load(new URLSearchParams())).rejects.toMatchObject({ status: 400 });
    await expect(aviationAirportFeed.load(new URLSearchParams("id=../x"))).rejects.toMatchObject({ status: 400 });
  });

  it("load each tile once, by the Data API's lat0,lon0,lat1,lon1 bbox, and merge airports on tile edges", async () => {
    const asked: { url: string; ua: string | undefined }[] = [];
    setUpstreamTransport(async (url, req) => {
      asked.push({ url, ua: req.headers["User-Agent"] });
      return [metar({ obsTime: Date.now() / 1000 - 600 }), metar({ icaoId: url.includes("bbox=40,") ? "KICT" : "KTUL", obsTime: Date.now() / 1000 - 600 })];
    });
    const res = await aviationMetarsFeed.load(new URLSearchParams("bbox=-120,30,-110,50"));
    expect(asked.map((a) => a.url).sort()).toEqual([
      "https://aviationweather.gov/api/data/metar?format=json&bbox=30,-120,40,-110",
      "https://aviationweather.gov/api/data/metar?format=json&bbox=40,-120,50,-110",
    ]);
    expect(asked[0]!.ua).toMatch(/StormCentral/);
    expect(res.airports.map((a) => a[0]).sort()).toEqual(["KICT", "KOKC", "KTUL"]);
    // Cached: a second viewer of the same tiles costs nothing upstream.
    await aviationMetarsFeed.load(new URLSearchParams("bbox=-120,30,-110,50"));
    expect(asked).toHaveLength(2);
  });

  it("read the Data API's empty answer (204, no body) as no data", async () => {
    setUpstreamTransport(async () => {
      throw new SyntaxError("Unexpected end of JSON input");
    });
    expect((await aviationMetarsFeed.load(new URLSearchParams("bbox=170,-90,180,-80"))).airports).toEqual([]);
    expect(await aviationAirportFeed.load(new URLSearchParams("id=ZZZZ"))).toMatchObject({ metar: null, taf: null });
  });

  it("ask for the few airports around a place alone where the file of all can't be had, and share the answer", async () => {
    const asked: string[] = [];
    const at = Math.round(Date.now() / 1000) - 600;
    const snow = (icaoId: string, lat: number, lon: number, name = "Fargo/Hector Intl, ND, US") => metar({ icaoId, lat, lon, name, obsTime: at, rawOb: `METAR ${icaoId} 201752Z 18012KT 2SM -SN OVC011 M03/M05 A2998 RMK AO2` });
    setUpstreamTransport(async (url) => {
      asked.push(url);
      return [snow("KFAR", 46.9, -96.8), snow("KJKJ", 46.84, -96.66), snow("KBIS", 46.77, -100.75)];
    });
    const first = await aviationNowFeed.load(new URLSearchParams("lat=46.8721&lon=-96.8123"));
    expect(first).toEqual({ airports: [{ id: "KFAR", town: "Fargo", lat: 46.9, lon: -96.8, at: at * 1000, falls: "-SN", sky: 3, elevM: 397, tempC: -3 }, expect.objectContaining({ id: "KJKJ" })] });
    expect(asked).toEqual(["https://aviationweather.gov/api/data/metar?format=json&hours=2&bbox=46.36,-97.59,47.44,-96.01"]);
    await aviationNowFeed.load(new URLSearchParams("lat=46.91&lon=-96.79"));
    expect(asked).toHaveLength(1);
    await expect(aviationNowFeed.load(new URLSearchParams("lat=x&lon=1"))).rejects.toMatchObject({ status: 400 });
    // Not to be had is no "nothing falls".
    setUpstreamTransport(async (url) => {
      throw new HttpError("Upstream 503 for aviationweather.gov", 503, url);
    });
    await expect(aviationNowFeed.load(new URLSearchParams("lat=30&lon=-85"))).rejects.toBeTruthy();
  });

  it("serve SIGMETs and G-AIRMETs even when one of them is down", async () => {
    setUpstreamTransport(async (url) => {
      if (url.includes("gairmet")) throw new HttpError("Upstream 403 for aviationweather.gov", 403, url);
      return [];
    });
    const res = await aviationAdvisoriesFeed.load(new URLSearchParams());
    expect(res.unavailable).toEqual(["gairmets"]);
  });
});
