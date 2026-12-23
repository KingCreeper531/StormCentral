import { describe, expect, it } from "vitest";
import { translator } from "../i18n";
import "../i18n/all";
import { fullPlaceName } from "../us-states";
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
const a = (areaDesc = "", description = "") => ({ areaDesc, description });

describe("where a warning is", () => {
  it("is read from its text: the towns, the counties and the state", () => {
    expect(warnedPlaces(a(), TORGLD)).toEqual({ towns: ["McCook", "Culbertson"], counties: ["Red Willow", "Hitchcock"], states: ["Nebraska"], parishes: false });
    expect(warnedPlaces(a(), SVSGLD)).toEqual({ towns: [], counties: ["Hitchcock"], states: ["Nebraska"], parishes: false });
    const rlx = warnedPlaces(a("", SVRRLX));
    expect(rlx.towns).toHaveLength(13);
    expect(rlx.towns.at(-1)).toBe("Fraziers Bottom");
    expect(rlx.counties).toEqual(["Gallia", "Mason", "Jackson"]);
    expect(rlx.states).toEqual(["West Virginia", "Ohio"]);
    // Parks and airports aren't towns.
    expect(warnedPlaces(a("Upshur, WV; Lewis, WV"), FFWRLX).towns.slice(0, 2)).toEqual(["Buckhannon", "West Milford"]);
  });
  it("comes from the area list when the text names no towns", () => {
    expect(warnedPlaces(a("Randolph, WV; Pocahontas, WV; Garrett, MD"))).toEqual({ towns: [], counties: ["Randolph", "Pocahontas", "Garrett"], states: ["West Virginia", "Maryland"], parishes: false });
    expect(warnedPlaces(a("Coastal waters from Cape Fear to Little River Inlet out 20 nm"))).toEqual({ towns: [], counties: [], states: [], parishes: false });
  });
  it("keeps the names of counties that start with a direction", () => {
    const text = "* Tornado Warning for...\n  Northern West Baton Rouge Parish in southeastern Louisiana...\n\n* Until 6 PM";
    expect(warnedPlaces(a("", text))).toMatchObject({ counties: ["West Baton Rouge"], states: ["Louisiana"], parishes: true });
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
