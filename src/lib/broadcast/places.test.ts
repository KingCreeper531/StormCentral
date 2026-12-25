import { describe, expect, it } from "vitest";
import { translator } from "../i18n";
import "../i18n/all";
import { fullPlaceName } from "../us-states-in-text";
import { motionIn, placeLines, warnedPlaces } from "./places";

const en = translator("en");
const es = translator("es");

/** Real texts, shortened: NWS Goodland's tornado warning and the update of the one before it, May 17, 2019. */
const TORGLD = `WFUS53 KGLD 172237
TORGLD
NEC087-145-172300-
/O.NEW.KGLD.TO.W.0008.190517T2237Z-190517T2300Z/

BULLETIN - EAS ACTIVATION REQUESTED
Tornado Warning
National Weather Service Goodland KS
537 PM CDT Fri May 17 2019

The National Weather Service in Goodland has issued a

* Tornado Warning for...
  West central Red Willow County in southwestern Nebraska...
  Southeastern Hitchcock County in southwestern Nebraska...

* Until 600 PM CDT.

* At 537 PM CDT, a severe thunderstorm capable of producing a tornado
  was located 9 miles south of Culbertson, or 10 miles southeast of
  Trenton, moving northeast at 30 mph.

* Locations impacted include...
  McCook and Culbertson.

PRECAUTIONARY/PREPAREDNESS ACTIONS...

LAT...LON 4001 10087 4008 10099 4033 10076 4020 10054
TIME...MOT...LOC 2237Z 226DEG 25KT 4009 10085

HAIL...2.50IN
`;
const SVSGLD = `Severe Weather Statement
National Weather Service Goodland KS
533 PM CDT Fri May 17 2019

NEC087-172245-
/O.CON.KGLD.TO.W.0007.000000T0000Z-190517T2245Z/
Hitchcock NE-
533 PM CDT Fri May 17 2019

...A TORNADO WARNING REMAINS IN EFFECT UNTIL 545 PM CDT FOR
SOUTHEASTERN HITCHCOCK COUNTY...
`;
/** NWS Charleston, the same evening. */
const SVRRLX = `* Severe Thunderstorm Warning for...
  Southeastern Gallia County in southeastern Ohio...
  Southern Mason County in western West Virginia...
  South central Jackson County in northwestern West Virginia...

* Until 700 PM EDT.

* Locations impacted include...
  Nitro, Winfield, Eleanor, Buffalo, Poca, Cross Lanes, Teays Valley,
  Bancroft, Southside, Liberty, Ashton, Grimms Landing and Fraziers
  Bottom.

This includes the following highways...
`;
const FFWRLX = `* Some locations that will experience flooding include...
  Buckhannon, Audra State Park, West Milford, Junior, Lost Creek,
  Jane Lew, Womelsdorf (Coalton), Volga, Century, Ellamore, Overhill
  and Hodgesville.
`;
/** NWS Tulsa writes its towns in two columns, each with three dots behind it (December 2026). */
const TORTSA = `HAZARD...Tornado.

IMPACT...Flying debris will be dangerous to those caught without
shelter.

Locations in or near the path include...
Springdale...                      Rogers...
Bentonville...                     Bella Vista...
Pea Ridge...                       Centerton...
Eureka Springs...

This includes Interstate 49 in Arkansas between mile markers 72 and
93.`;
const a = (areaDesc = "", description = "", states?: string[]) => ({ areaDesc, description, states });

describe("where a warning is", () => {
  it("is read from its text: the towns, the counties and the state", () => {
    expect(warnedPlaces(a(), TORGLD)).toEqual({ towns: ["McCook", "Culbertson"], areas: ["Red Willow", "Hitchcock"], states: ["Nebraska"], kind: "counties" });
    expect(warnedPlaces(a(), SVSGLD)).toEqual({ towns: [], areas: ["Hitchcock"], states: ["Nebraska"], kind: "counties" });
    const rlx = warnedPlaces(a("", SVRRLX));
    expect(rlx.towns).toHaveLength(13);
    expect(rlx.towns.at(-1)).toBe("Fraziers Bottom");
    expect(rlx.areas).toEqual(["Gallia", "Mason", "Jackson"]);
    expect(rlx.states).toEqual(["West Virginia", "Ohio"]);
    // Parks and airports aren't towns.
    expect(warnedPlaces(a("Upshur, WV; Lewis, WV"), FFWRLX).towns.slice(0, 2)).toEqual(["Buckhannon", "West Milford"]);
  });
  it("comes from the area list when the text names no towns", () => {
    expect(warnedPlaces(a("Randolph, WV; Pocahontas, WV; Garrett, MD"))).toEqual({ towns: [], areas: ["Randolph", "Pocahontas", "Garrett"], states: ["West Virginia", "Maryland"], kind: "counties" });
  });
  it("reads towns in columns, each with three dots behind it", () => {
    expect(warnedPlaces(a("Benton, AR; Carroll, AR", TORTSA)).towns).toEqual(["Springdale", "Rogers", "Bentonville", "Bella Vista", "Pea Ridge", "Centerton", "Eureka Springs"]);
    expect(warnedPlaces(a("", "Locations in or near the path include...\nSouth Coffeyville...")).towns).toEqual(["South Coffeyville"]);
    // One column ends where the next begins, also without the dots.
    expect(warnedPlaces(a("", "Locations impacted include...\nOzark                 Wiederkehr Village\nWatalula\n\nThis includes")).towns).toEqual(["Ozark", "Wiederkehr Village", "Watalula"]);
  });
  it("knows a list's last dot from the one in \"St.\", and a list without towns", () => {
    expect(warnedPlaces(a("", "* Locations impacted include...\n  Fort Pierce, Port St.\n  Lucie and Stuart.\n- http://www.weather.gov/safety/flood\n")).towns).toEqual(["Fort Pierce", "Port St. Lucie", "Stuart"]);
    const rural = warnedPlaces(a("Franklin, AR", "Locations in or near the path include...\nMainly rural areas of Franklin County."));
    expect(rural.towns).toEqual([]);
    expect(placeLines(rural, en, { max: 3 })).toEqual(["Franklin County, Arkansas"]);
  });
  it("names the zones of a winter storm, a wind or a marine warning, which its list gives without a state", () => {
    const blizzard = warnedPlaces(a("Le Sueur; Rice; Blue Earth; Waseca; Steele; Faribault; Freeborn", "* WHERE...Portions of south central Minnesota.", ["MN"]));
    expect(blizzard).toEqual({ towns: [], areas: ["Le Sueur", "Rice", "Blue Earth", "Waseca", "Steele", "Faribault", "Freeborn"], states: ["Minnesota"], kind: "names" });
    expect(placeLines(blizzard, en, { max: 3 })[0]).toBe("Le Sueur, Rice, Blue Earth and 4 more, Minnesota");
    expect(placeLines(blizzard, es, { max: 3 })[0]).toBe("Le Sueur, Rice, Blue Earth y 4 más, Minnesota");
    const sea = "Coastal waters from Cape Fear to Little River Inlet out 20 nm";
    expect(placeLines(warnedPlaces(a(sea)), en, { max: 3 })).toEqual([sea]);
  });
  it("keeps the names of counties that start with a direction", () => {
    const text = "* Tornado Warning for...\n  Northern West Baton Rouge Parish in southeastern Louisiana...\n\n* Until 6 PM";
    expect(warnedPlaces(a("", text))).toMatchObject({ areas: ["West Baton Rouge"], states: ["Louisiana"], kind: "parishes" });
  });
});

describe("the place line", () => {
  const gld = warnedPlaces(a(), TORGLD);
  it("starts with the place on air when the warning names it, and always says the state", () => {
    expect(placeLines(gld, en, { max: 3 })[0]).toBe("McCook and Culbertson, Nebraska");
    expect(placeLines(gld, en, { max: 3, first: "Culbertson" })[0]).toBe("Culbertson and McCook, Nebraska");
    expect(placeLines(gld, en, { max: 3, first: "Denver" })[0]).toBe("McCook and Culbertson, Nebraska");
  });
  it("says how many more there are, and gets shorter by naming fewer", () => {
    const rlx = warnedPlaces(a("", SVRRLX));
    expect(placeLines(rlx, en, { max: 3, short: true })).toEqual([
      "Nitro, Winfield, Eleanor and 10 more, West Virginia and Ohio",
      "Nitro, Winfield and 11 more, West Virginia and Ohio",
      "Nitro and 12 more, West Virginia and Ohio",
      "Nitro and 12 more, WV and OH",
    ]);
  });
  it("names counties as counties, in both languages", () => {
    const four = warnedPlaces(a("Randolph, WV; Pocahontas, WV; Upshur, WV; Barbour, WV"));
    expect(placeLines(four, en, { max: 3 })[0]).toBe("Randolph, Pocahontas, Upshur and Barbour Counties, West Virginia");
    expect(placeLines(four, es, { max: 3 })[0]).toBe("Condados de Randolph, Pocahontas, Upshur y Barbour, West Virginia");
    expect(placeLines(warnedPlaces(a(), SVSGLD), en, { max: 1, short: true })).toEqual(["Hitchcock County, Nebraska", "Hitchcock County, NE"]);
    expect(placeLines(warnedPlaces(a("Caddo, LA")), en, { max: 1 })).toEqual(["Caddo Parish, Louisiana"]);
  });
  it("leaves the word out where the name is no county's", () => {
    const one = (area: string) => placeLines(warnedPlaces(a(area)), en, { max: 3 })[0];
    expect(one("City of Richmond, VA")).toBe("City of Richmond, Virginia");
    expect(one("Baltimore City, MD")).toBe("Baltimore City, Maryland");
    expect(one("St. Louis City, MO")).toBe("St. Louis City, Missouri");
    expect(one("San Juan, PR")).toBe("San Juan, Puerto Rico");
    expect(one("Anchorage, AK")).toBe("Anchorage, Alaska");
    expect(one("District of Columbia, DC")).toBe("District of Columbia");
    // Virginia has counties called Charles City and James City.
    expect(one("James City, VA")).toBe("James City County, Virginia");
    expect(one("Henrico, VA; City of Richmond, VA")).toBe("Henrico and City of Richmond, Virginia");
    expect(placeLines(warnedPlaces(a("City of Richmond, VA")), es, { max: 1 })[0]).toBe("City of Richmond, Virginia");
  });
  it("is left out when nobody says where it is", () => {
    expect(placeLines(warnedPlaces(a()), en, { max: 3, short: true })).toEqual([]);
  });
  it("writes a place's state out", () => {
    expect(fullPlaceName("Culbertson, NE")).toBe("Culbertson, Nebraska");
    expect(fullPlaceName("Wayne Township, Noble County, OH")).toBe("Wayne Township, Noble County, Ohio");
    expect(fullPlaceName("Paris, FR")).toBe("Paris, FR");
    expect(fullPlaceName("My location")).toBe("My location");
  });
});

describe("the storm's motion in a text", () => {
  it("is read with its date", () => {
    const m = motionIn(TORGLD, "2019-05-17T22:37:00Z")!;
    expect(m).toMatchObject({ time: "2019-05-17T22:37:00.000Z", headingDeg: 46, speedKt: 25 });
    expect(m.positions[0]![0]).toBeCloseTo(-100.85);
    expect(m.positions[0]![1]).toBeCloseTo(40.09);
    expect(motionIn("TIME...MOT...LOC 2358Z 226DEG 25KT 4009 10085", "2019-05-18T00:01:00Z")!.time).toBe("2019-05-17T23:58:00.000Z");
    expect(motionIn(SVSGLD, "2019-05-17T22:33:00Z")).toBeNull();
  });
});
