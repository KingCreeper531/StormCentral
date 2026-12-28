import { afterEach, describe, expect, it, vi } from "vitest";
import { around, loadWhatCame, outlineOf, whatCameFeed } from "./feeds/what-came";
import type { StormReport } from "./feeds/storm-reports";
import { setUpstreamTransport } from "./feeds/upstream";
import FIXTURE from "./__fixtures__/what-came.json";
import { destination } from "./geo";
import { addWords, translator } from "./i18n/core";
import { ES, fillEs } from "./i18n/es";
import { cameWords, deathsIn, ratingOf, SO_FAR_MS, speaksOfDeaths, tornadoWords, whatCame, whatOf, type WhatCame } from "./what-came";
import { keyOfAlert, type CameKind, type WarningKey } from "./what-came-key";

addWords("es", ES, fillEs);
const [en, es] = [translator("en"), translator("es")];
const show = { hail: (mm: number) => `${Math.round((mm / 25.4) * 100) / 100} in`, wind: (ms: number) => `${Math.round(ms * 2.236936)} mph`, distance: (km: number) => `${Math.round((km / 1.609344) * 10) / 10} mi` };
const LONG = "A long tornado is often reported only where it began, so one may have crossed this area without a report here.";
const LATER = Date.parse("2026-12-24T12:00:00Z");
const MIN = 60_000;

const ISSUED = "2024-05-06T22:00:00.000Z";
const ENDED = "2024-05-06T22:45:00.000Z";
const outline = { type: "Polygon" as const, coordinates: [[[-98, 35], [-97.5, 35], [-97.5, 35.5], [-98, 35.5], [-98, 35]]] };
let n = 0;
const report = (minute: number, typeText: string, o: Partial<StormReport> = {}): StormReport => {
  const kind = /FUNNEL/.test(typeText) ? "funnel" : /TORNADO|SPOUT/.test(typeText) ? "tornado" : typeText === "HAIL" ? "hail" : /DMG/.test(typeText) ? "wind-damage" : /WND|WIND/.test(typeText) ? "wind" : /FLOOD|DEBRIS/.test(typeText) ? "flood" : "rain";
  return { id: `r${n++}`, time: new Date(Date.parse(ISSUED) + minute * MIN).toISOString(), kind, typeText, magnitude: null, unit: null, measured: null, place: "", county: null, state: "OK", source: null, remark: null, wfo: "OUN", lat: 35.2, lon: -97.7, ...o };
};
const came = (reports: StormReport[], kind: CameKind = "TO", warned: (r: StormReport) => boolean = () => false) => whatCame({ kind, issued: ISSUED, ended: ENDED, outline }, reports, warned);
const say = (c: WhatCame, t = en, now = LATER) => cameWords(c, t, show, now).join(" ");

describe("what is counted", () => {
  it("takes reports from the warning's start to its end, both minutes included", () => {
    expect(came([report(-1, "HAIL"), report(0, "HAIL"), report(45, "HAIL"), report(46, "HAIL")]).hail.n).toBe(2);
  });

  it("takes reports up to a kilometer outside the outline", () => {
    const edge = { lat: 35.25, lon: -97.5 };
    const at = (km: number) => report(5, "TORNADO", destination(edge, 90, km));
    expect([came([at(0.9)]).tornadoes, came([at(1.1)]).tornadoes, came([at(30)]).tornadoes]).toEqual([1, 0, 0]);
  });

  it("goes by the NWS's own words", () => {
    const of = (typeText: string) => whatOf(report(0, typeText));
    expect(["TORNADO", "LANDSPOUT", "WATERSPOUT", "WATER SPOUT", "FUNNEL CLOUD", "HAIL", "TSTM WND GST", "MARINE TSTM WIND", "TSTM WND DMG", "FLASH FLOOD", "FLOOD", "DEBRIS FLOW"].map(of)).toEqual([
      "tornado", "tornado", "waterspout", "waterspout", "funnel", "hail", "wind", "wind", "damage", "flood", "flood", "flood",
    ]);
    for (const other of ["NON-TSTM WND GST", "NON-TSTM WND DMG", "HIGH SUST WINDS", "COASTAL FLOOD", "LAKESHORE FLOOD", "HEAVY RAIN"]) expect(of(other), other).toBe("other");
  });

  it("gives the largest hail and the strongest wind, in whatever unit they came", () => {
    const c = came([report(5, "HAIL", { magnitude: 1, unit: "INCH" }), report(6, "HAIL", { magnitude: 2.5, unit: "INCH" }), report(7, "HAIL"), report(8, "TSTM WND GST", { magnitude: 70, unit: "MPH" }), report(9, "TSTM WND GST", { magnitude: 58, unit: "KTS" })]);
    expect(c.hail).toEqual({ n: 3, mm: 63.5 });
    expect(Math.round(c.wind.ms! * 2.236936)).toBe(70);
  });
});

describe("the sentences", () => {
  it("for a full one, in the order of the danger", () => {
    const c = came([report(16, "TORNADO"), report(20, "TORNADO"), report(5, "HAIL", { magnitude: 2.5, unit: "INCH" }), report(8, "TSTM WND GST", { magnitude: 70, unit: "MPH" }), report(9, "TSTM WND DMG"), report(10, "FLASH FLOOD"), report(11, "FLOOD"), report(12, "FUNNEL CLOUD")]);
    expect(say(c)).toBe("Inside it: 2 tornado reports, 1 funnel cloud report, hail up to 2.5 in, wind up to 70 mph, 1 report of wind damage, and 2 reports of flooding. By the reports, the first tornado inside it came 16 minutes after the warning.");
    expect(say(c, es)).toBe("Dentro de él: 2 reportes de tornado, 1 reporte de nube embudo, granizo de hasta 2.5 pulgadas, viento de hasta 70 mph, 1 reporte de daños por viento y 2 reportes de inundación. Según los reportes, el primer tornado dentro de él llegó 16 minutos después del aviso.");
    expect(say(came([report(1, "HAIL"), report(2, "TSTM WND GST")]))).toBe(`Inside it: hail of unknown size and strong wind. ${LONG}`);
    expect(say(came([report(0, "TORNADO")]))).toContain("By the reports, the first tornado inside it came in the same minute as the warning.");
    expect(say(came([report(1, "TORNADO")]))).toContain("came 1 minute after the warning.");
  });

  it("never says that nothing happened", () => {
    const nothing = say(came([], "SV"));
    expect(nothing).toBe("There's no report from inside it. That doesn't mean nothing happened: at night, where few people live, or where power and phones are out, much is never reported.");
    // Heavy rain was reported: "nobody reported anything" would be wrong.
    expect(say(came([report(5, "HEAVY RAIN")], "SV"))).toMatch(/^No tornado, hail, thunderstorm wind or flooding was reported inside it\. That doesn't mean/);
  });

  it("says so far for a day, and that floods come in later", () => {
    const end = Date.parse(ENDED);
    expect(say(came([], "SV"), en, end + SO_FAR_MS - 1)).toBe("There's no report from inside it so far. Reports often come in hours later.");
    expect(say(came([report(5, "HAIL", { magnitude: 1, unit: "INCH" })], "SV"), en, end + SO_FAR_MS - 1)).toBe("Inside it so far: hail up to 1 in. Reports often come in hours later.");
    expect(say(came([]), en, end + SO_FAR_MS)).not.toContain("so far");
    expect(say(came([], "FF"), en, end + 3 * SO_FAR_MS)).toMatch(/Flooding is often reported days later\.$/);
    expect(say(came([], "FF"), en, end + 8 * SO_FAR_MS)).not.toContain("days later");
  });

  it("tells a tornado just before or after apart, and whether another warning held that spot", () => {
    expect(say(came([report(-4, "TORNADO")]))).toBe(`There's no report from inside it. A tornado was reported 4 minutes before it. ${LONG}`);
    expect(say(came([report(-4, "TORNADO")], "TO", () => true))).toContain("A tornado was reported 4 minutes before it, when another tornado warning was in effect there.");
    // Beside one that came before nobody was warned of, "the first came after" would be wrong.
    const both = say(came([report(-4, "TORNADO"), report(10, "TORNADO")]));
    expect(both).toBe("Inside it: a tornado. A tornado was reported 4 minutes before it.");
    expect(say(came([report(-4, "TORNADO"), report(10, "TORNADO")], "TO", (r) => r.time < ISSUED))).toContain("By the reports, the first tornado inside it came 10 minutes after the warning. A tornado was reported 4 minutes before it, when");
    expect(say(came([report(46, "TORNADO")]))).toContain("A tornado was reported 1 minute after its end.");
    for (const far of [-16, 61]) expect(say(came([report(far, "TORNADO")]))).toBe(`There's no report from inside it. ${LONG}`);
    // Of two, the one no other warning held.
    expect(came([report(-2, "TORNADO", { id: "held" }), report(-9, "TORNADO")], "TO", (r) => r.id === "held").before).toEqual({ minutes: 9, warned: false, strong: false, deaths: 0 });
  });

  it("says that a tornado may have crossed, for a tornado warning with none reported", () => {
    const hail = [report(5, "HAIL", { magnitude: 1, unit: "INCH" })];
    expect(say(came(hail))).toBe(`Inside it: hail up to 1 in. ${LONG}`);
    expect(say(came([]), en, Date.parse(ENDED) + MIN)).toBe(`There's no report from inside it so far. ${LONG} Reports often come in hours later.`);
    for (const c of [came([report(5, "TORNADO")]), came(hail, "SV"), came([], "FF")]) expect(say(c)).not.toContain("long tornado");
  });

  it("says when a tornado came only for tornado warnings", () => {
    const c = came([report(-4, "TORNADO"), report(44, "TORNADO")], "SV");
    expect(say(c)).toBe("Inside it: a tornado.");
  });

  it("says how strong a tornado was and how far it went, when its report does", () => {
    const with_ = (...remarks: string[]) => say(came(remarks.map((remark, i) => report(5 + i, "TORNADO", { remark }))));
    expect(with_("AN EF2 TORNADO.")).toContain("Its report rates it EF2. ");
    expect(with_("ON THE GROUND ALONG A 5.4 MILE PATH.")).toContain("Its report gives it a path of 5.4 mi.");
    expect(with_("EF1 TORNADO_ 5.96 MILE PATH LENGTH_ MAX PATH WIDTH 250 YARDS.", "An EF-3 tornado.", "")).toContain("Inside it: 3 tornado reports. The strongest rating in these reports is EF3, the longest path 6 mi.");
    expect(with_("TREES DOWN.")).not.toMatch(/rate|path/);
  });

  it("gives deaths only from the Weather Service's own mark for them", () => {
    expect(["DELAYED REPORT *** 1 FATAL *** VEHICLE SWEPT AWAY. *** 2 FATAL ***", "*** 9 FATAL_ 100 INJ *** THIS TORNADO", "*** 1 FATAL *** EF3", "*** 3 INJ ***", "NO INJURIES OR FATALITIES", "Fatalities: 0", "POSSIBLE ONE DEATH", null].map(deathsIn)).toEqual([2, 9, 1, 0, 0, 0, 0, 0]);
    // Reports of one storm repeat its dead: the most a single one says, never their sum.
    const c = came([report(5, "TORNADO", { remark: "*** 9 FATAL *** EF4" }), report(9, "TORNADO", { remark: "*** 7 FATAL ***" }), report(12, "TSTM WND DMG", { remark: "*** 1 FATAL *** TREE ON CAR" })]);
    expect(say(c)).toMatch(/^Inside it: 2 tornado reports and 1 report of wind damage\. Reports from inside it say that at least 9 people died\./);
    // The drowned of a rip current are marked the same way.
    expect(came([report(5, "RIP CURRENTS", { remark: "*** 1 FATAL ***" })], "SV").deaths).toBe(0);
    expect(say(came([report(5, "TSTM WND DMG", { remark: "*** 1 FATAL ***" })]), es)).toContain("dicen que murió al menos 1 persona.");
  });

  it("takes no rating or length from a remark that has two", () => {
    expect(tornadoWords("A SUPERCELL THAT HAD AN EF-2 TORNADO IN OTTAWA DEVELOPED A SECOND ONE_ RATED EF0.").ef).toBeNull();
    expect(tornadoWords("SURVEYS ARE ONGOING, BUT A MINIMUM OF EF-3 DAMAGE HAS OCCURRED")).toMatchObject({ ef: 3, atLeast: true });
    expect(tornadoWords("AT LEAST ONE EF2 TORNADO")).toMatchObject({ ef: 2, atLeast: false });
    for (const none of ["DAMAGE WAS BELOW EF0", "NOT HIGHER THAN AN EF1"]) expect(tornadoWords(none).ef, none).toBeNull();
    expect(tornadoWords("PRELIMINARY DAMAGE RATING OF AT LEAST EF4. ESTIMATED PATH LENGTH OF 20 MILES THRU MOORE.")).toEqual({ ef: 4, atLeast: true, pathMi: 20 });
    expect(tornadoWords("Path Length /statute/: 0.32 miles Path Width /maximum/: 100 yards Rating: EF1").pathMi).toBe(0.32);
    for (const none of ["1/4 MILE PATH", "PATH WIDTH OF 2 MILES", "2 MILE PATH WIDTH", "A 1.5 TO 2 MILE PATH LENGTH", "2-3 MILE PATH", "3 OR 4 MILE TRACK", "MULTIPLE BRIEF TORNADOES CAUSED EF-0 DAMAGE ALONG A MORE THAN 50 MILE PATH", "PATH LENGTH OF 3 MILES... A 5 MILE PATH", "LIFTED 3.5 MILES SE"]) expect(tornadoWords(none).pathMi, none).toBeNull();
  });

  it("goes by the report's own number for the rating, and leaves room above where its words do", () => {
    expect(ratingOf({ magnitude: 4, unit: "F", remark: "BRIEFLY RATED EF4. IT WENT ON AS AN EF3." })).toEqual({ ef: 4, atLeast: false });
    // Mayfield and Parkersburg: they were an EF4 and an EF5 in the end.
    expect(ratingOf({ magnitude: null, unit: null, remark: "SURVEY IS ONGOING, BUT A MINIMUM OF EF-3 DAMAGE HAS OCCURRED." })).toEqual({ ef: 3, atLeast: true });
    expect(ratingOf({ magnitude: null, unit: null, remark: "POTENTIAL TORNADO INTENSITY OF GREATER THAN EF3...WITH" })).toEqual({ ef: 3, atLeast: true });
    expect(ratingOf({ magnitude: null, unit: null, remark: "EF2 OR HIGHER" })).toEqual({ ef: 2, atLeast: true });
    for (const range of ["EF2-3 DAMAGE", "EF1 TO EF2", "EF0 or 1"]) expect(ratingOf({ magnitude: null, unit: null, remark: range }), range).toBeNull();
  });

  it("says that people died, without a number, when only a report's own words do", () => {
    for (const yes of ["BASEMENT APARTMENT FLOODED. 3 FATALITIES REPORTED.", "TWO CHILDREN DROWNED.", "A man was killed when a tree fell.", "ONE DEATH CONFIRMED.", "ONE PERSON KILLED... FIVE PEOPLE INJURED", "HIGH VOLTAGE POWER POLES SNAPPED ***1 FATALITY*** IN VEHICLE", "FATALLY INJURING THE TRUCK DRIVER."]) expect(speaksOfDeaths(yes), yes).toBe(true);
    for (const no of ["NO INJURIES OR FATALITIES", "NO FATALITIES REPORTED", "Fatalities: 0", "DEAD TREES DOWN", "30 CATTLE KILLED", "SEVERAL HORSES DROWNED. LIVESTOCK DEATHS", "POWER LINES DOWN", "NO ONE WAS KILLED", "NO INJURIES/DEATHS.", "NO REPORT OF INJURIES_ FATALITIES OR DAMAGE.", "THE TORNADO CAUSED 0 INJURIES AND 0 FATALITIES.", "FATALITIES: NONE", "INJURIES HAVE OCCURRED. DEATHS IF ANY UNKNOWN.", "ONE POSSIBLE FATALITY.", "UNCONFIRMED FATALITIES.", "ROOF DAMAGE TO A BUILDING IN DEATH VALLEY NATIONAL PARK.", "THE DEATH OF A HORSE", "HAIL RESULTED IN THE DEATH OF AT LEAST 27 BIRDS.", "There was not a death_ but an injury. The original report of a death was wrong.", "A FAMILY NEARLY DROWNED", null]) expect(speaksOfDeaths(no), String(no)).toBe(false);
    expect(say(came([report(5, "FLASH FLOOD", { remark: "3 FATALITIES REPORTED." })], "FF"))).toBe("Inside it: 1 report of flooding. Reports from inside it speak of people who died.");
  });

  describe("a strong or deadly tornado whose one report stands outside", () => {
    const HERE = "A report often names only where a tornado began, so it may have come through here too.";
    const west = (km: number) => destination({ lat: 35.25, lon: -98 }, 270, km);
    const outside = (km: number, minute: number, remark: string) => report(minute, "TORNADO", { ...west(km), remark });

    it("gives its dead, and not a smaller number from inside", () => {
      // Beauregard, March 3, 2019: the report was 3.8 km west of the warning.
      const beauregard = say(came([outside(3.8, 2, "*** 23 FATAL, 90 INJ *** TO AN EF4"), report(5, "TORNADO"), report(9, "TSTM WND DMG")]));
      expect(beauregard).toBe(`Inside it: a tornado and 1 report of wind damage. A tornado reported near this area, before or during the warning, killed at least 23 people by its report. ${HERE} By the reports, the first tornado inside it came 5 minutes after the warning.`);
      // Rolling Fork, March 24, 2023: 16 by the report outside, 1 by one inside.
      const rollingFork = came([outside(5, 4, "*** 16 FATAL *** EF4"), report(12, "TORNADO", { remark: "*** 1 FATAL ***" })]);
      expect(say(rollingFork)).toContain("killed at least 16 people by its report.");
      expect(say(rollingFork)).toContain(`by its report. ${HERE} Reports from inside this area name at least 1 person who died. By the reports,`);
      // Memphis 124 of April 27, 2011: 18 near by, and 14 who died inside for certain. They may be two tornadoes.
      const memphis = came([outside(5, 4, "*** 18 FATAL *** EF5"), report(12, "TORNADO", { remark: "*** 14 FATAL ***" })]);
      expect(say(memphis)).toMatch(/killed at least 18 people by its report\. .* here too\. Reports from inside this area name at least 14 people who died\./);
      expect(say(memphis, es)).toContain("nombran al menos a 14 personas que murieron.");
      expect(say(came([outside(5, 4, "*** 18 FATAL ***"), report(12, "TSTM WND DMG", { remark: "TWO FATALITIES REPORTED." })]))).toContain("here too. Reports from inside it speak of people who died.");
      expect(say(rollingFork, es)).toContain("mató al menos a 16 personas según su reporte.");
      // The other way round both are said, the larger first.
      expect(say(came([outside(5, 4, "*** 1 FATAL ***"), report(12, "TORNADO", { remark: "*** 3 FATAL ***" })]))).toMatch(/at least 3 people died\. A tornado reported near this area.* killed at least 1 person by its report/);
    });

    it("tells one at the edge just before only once", () => {
      // Joplin's second warning: an EF2 inside, and the EF5 at its edge seven minutes before.
      const joplin = say(came([report(-7, "TORNADO", { remark: "*** 122 FATAL *** EF5" }), report(-2, "TORNADO"), report(14, "TORNADO", { remark: "EF2" })], "TO", (r) => r.time < ISSUED));
      expect(joplin).toBe(`Inside it: a tornado. By the reports, the first tornado inside it came 14 minutes after the warning. A tornado was reported 7 minutes before it, when another tornado warning was in effect there. By its report, that one killed at least 122 people. ${HERE}`);
      expect(say(came([report(-5, "TORNADO", { remark: "AT LEAST EF4" })]))).toContain(`A tornado was reported 5 minutes before it. That one was strong. ${HERE}`);
    });

    it("tells the dead inside after one at the edge that killed more", () => {
      const edge = say(came([report(-7, "TORNADO", { remark: "*** 65 FATAL *** EF4" }), report(14, "TORNADO", { remark: "*** 7 FATAL ***" })], "TO", (r) => r.time < ISSUED));
      expect(edge).toContain(`By its report, that one killed at least 65 people. ${HERE} Reports from inside this area name at least 7 people who died.`);
      expect(edge.match(/7 people/g)).toHaveLength(1);
    });

    it("says it without a number when there's none, and only of strong ones close by", () => {
      expect(say(came([outside(4, 2, "EF3 DAMAGE")]))).toMatch(/^There's no report from inside it\. A strong tornado was reported near this area, before or during the warning\./);
      for (const r of [outside(4, 2, "EF1"), outside(4, 46, "EF4"), outside(4, -46, "EF4"), outside(40, 2, "*** 23 FATAL ***")]) expect(say(came([r]))).toBe(`There's no report from inside it. ${LONG}`);
    });

    it("gives no rating that would pass for the deadly one's", () => {
      // Picher, May 10, 2008: the EF0 was another tornado, and the deadly one's report has no rating.
      const picher = say(came([report(10, "TORNADO", { remark: "*** 5 FATAL *** TOWN DESTROYED" }), report(30, "TORNADO", { remark: "EF0_ PATH LENGTH 2 MILES" })]));
      expect(picher).toBe("Inside it: 2 tornado reports. Reports from inside it say that at least 5 people died. By the reports, the first tornado inside it came 10 minutes after the warning.");
      const rated = (outer: string, inner: string) => say(came([outside(4, 2, outer), report(9, "TORNADO", { remark: inner })]));
      for (const outer of ["EF4", "*** 2 FATAL ***"]) expect(rated(outer, "EF2"), outer).not.toContain("EF2");
      expect(rated("EF3", "EF3")).toContain("Its report rates it EF3.");
      expect(say(came([report(9, "TORNADO", { remark: "*** 2 FATAL *** EF4" }), report(12, "TORNADO", { remark: "EF1" })]))).toContain("The strongest rating in these reports is EF4.");
    });
  });

  it("says of flood reports that they often leave out the worst", () => {
    const flood = (remark: string | null) => say(came([report(5, "FLASH FLOOD", { remark })], "FF"));
    // Kerr County, July 4, 2025: six reports, and none says that anybody died.
    expect(flood("GUADALUPE RIVER AT HUNT RISING FAST")).toBe("Inside it: 1 report of flooding. Flood reports often don't say how bad it was, or whether people died.");
    expect(flood("Corrects time of previous flash flood report from 4 NW Schley. *** 1 FATAL *** The vehicle was submerged.")).toBe("Inside it: 1 report of flooding. Reports from inside it say that at least 1 person died.");
  });

  it("judges nobody", () => {
    const all = [came([]), came([report(-4, "TORNADO"), report(50, "TORNADO")]), came([report(5, "HEAVY RAIN")], "FF")].flatMap((c) => [say(c), say(c, en, Date.parse(ENDED) + MIN)]).join(" ");
    expect(all).not.toMatch(/false|alarm|miss|wrong|late\b|fail|correct|verif|only \d/i);
  });
});

describe("the archive's answers", () => {
  afterEach(() => void vi.useRealTimers());
  const answers = (f: (typeof FIXTURE)["moore" | "garden" | "lawrence"], held: object[] = []) => {
    const asked: string[] = [];
    setUpstreamTransport(async (url) => {
      asked.push(url);
      if (url.includes("/json/vtec_event.py")) return f.event;
      if (url.includes("/geojson/vtec_event.py")) return f.shape;
      if (url.includes("lsrs_by_point")) return f.reports;
      if (url.includes("sbw_by_point")) return { sbws: held };
      throw new Error(url);
    });
    return asked;
  };
  const MOORE: WarningKey = { wfo: "OUN", year: 2013, kind: "TO", number: 24 };

  it("reads Moore's tornado warning of May 20, 2013", async () => {
    const asked = answers(FIXTURE.moore);
    expect(say(await loadWhatCame(MOORE))).toBe("Inside it: a tornado and hail up to 2.5 in. Its report rates it at least EF4, with a path of 20 mi. By the reports, the first tornado inside it came 16 minutes after the warning.");
    expect(asked.every((u) => u.startsWith("https://mesonet.agron.iastate.edu/"))).toBe(true);
    expect(asked).toHaveLength(3);
    expect((await loadWhatCame(MOORE)).page).toBe("https://www.weather.gov/oun/events-20130520");
  });

  it("reads a night warning in Nebraska with nothing reported", async () => {
    answers(FIXTURE.garden);
    const c = await loadWhatCame({ wfo: "LBF", year: 2024, kind: "SV", number: 62 });
    expect(c.page).toBeNull();
    expect(say(c)).toMatch(/^There's no report from inside it\. That doesn't mean/);
  });

  it("reads a warning that an EF5 crossed on April 27, 2011, without a report from inside it", async () => {
    // 14 people died in Lawrence County, Alabama. The tornado's reports are from before, to the west and at the edge.
    answers(FIXTURE.lawrence, [
      { phenomena: "TO", significance: "W", eventid: 69, wfo: "HUN", issue: "2011-04-27T20:17Z", expire: "2011-04-27T21:00Z" },
      { phenomena: "TO", significance: "W", eventid: 73, wfo: "HUN", issue: "2011-04-27T20:56Z", expire: "2011-04-27T21:30Z" },
    ]);
    const c = await loadWhatCame({ wfo: "HUN", year: 2011, kind: "TO", number: 73 });
    expect(say(c)).toBe(`There's no report from inside it. A tornado was reported 1 minute before it, when another tornado warning was in effect there. ${LONG}`);
    expect(say(c, es)).toContain("uno pudo haber cruzado esta zona sin ningún reporte aquí.");
    expect(c.page).toContain("event_04272011");
  });

  it("never takes a missing part for nothing", async () => {
    const f = FIXTURE.moore;
    for (const broken of [{ ...f, reports: {} }, { ...f, reports: null }, { ...f, shape: { features: [] } }, { ...f, event: { event_exists: true } }]) {
      answers(broken as unknown as typeof f);
      await expect(loadWhatCame(MOORE)).rejects.toThrow("something else");
    }
    answers({ ...f, event: { ...f.event, event_exists: false } });
    await expect(loadWhatCame(MOORE)).rejects.toMatchObject({ status: 404 });
    answers({ ...f, event: { ...f.event, utc_expire: new Date(Date.now() + 3_600_000).toISOString() } });
    await expect(loadWhatCame(MOORE)).rejects.toMatchObject({ status: 409 });
  });

  it("asks only for warnings that can exist", async () => {
    const asked = answers(FIXTURE.moore);
    for (const q of ["", "wfo=OUN&year=2013&kind=TO", "wfo=oun&year=2013&kind=TO&number=24", "wfo=OUN&year=2007&kind=TO&number=24", "wfo=OUN&year=2099&kind=TO&number=24", "wfo=OUN&year=2013&kind=TOA&number=24", "wfo=OUN&year=2013&kind=TO&number=0", "wfo=OUN%26x&year=2013&kind=TO&number=1"])
      await expect(whatCameFeed.load(new URLSearchParams(q)), q).rejects.toMatchObject({ status: 400 });
    expect(asked).toEqual([]);
  });

  it("draws a circle around the whole outline", () => {
    const c = around(outlineOf({ features: [{ geometry: outline }] })!);
    expect([c.lat, c.lon]).toEqual([35.25, -97.75]);
    // Half the diagonal: 36 km, a kilometer and a mile more.
    expect(c.miles).toBe(24);
  });

  it("knows the radar's past warnings by their name", () => {
    expect(keyOfAlert({ id: "iem-OUN.TO.W.0024.2013-05-20T19:40:00Z", sent: "2013-05-20T19:40:00Z" })).toEqual(MOORE);
    // An outline of New Year's Day of a warning from New Year's Eve.
    expect(keyOfAlert({ id: "iem-LIX.FF.W.0301.2023-01-01T00:10:00Z", sent: "2023-01-01T00:10:00Z", issued: "2022-12-31T22:00:00Z" })).toEqual({ wfo: "LIX", kind: "FF", number: 301, year: 2022 });
    for (const id of ["urn:oid:2.49.0.1.840.0.abc", "iem-OUN.FL.W.0024.2013-05-20T19:40:00Z", "iem-OUN.TO.A.0024.2013-05-20T19:40:00Z"]) expect(keyOfAlert({ id, sent: ISSUED })).toBeNull();
    // A replay of Katrina: there are no outlines to ask about.
    expect(keyOfAlert({ id: "iem-LIX.TO.W.0061.2005-08-29T11:10:00Z", sent: "2005-08-29T11:10:00Z" })).toBeNull();
  });
});
