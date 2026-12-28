import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import "@/lib/i18n/all";
import { translator } from "../i18n/core";
import { type Dam, damName, damsToMark, damTalk } from "./dams";
import { DAMS_FILE } from "./dams-file";

const said = (text: string) => damTalk(`Flash Flood Warning\n\n${text}\n\nTurn around, don't drown when encountering flooded roads.`)?.sentence ?? null;

describe("whether a warning speaks of a dam or levee in trouble (most of these are the weather service's own texts, 2015 to 2026)", () => {
  it.each([
    "* At 1032 PM EDT, failure of Edenville dam is ongoing with\nuncontrolled flow.",
    "* At 419 PM PST, Dam operators reported A hazardous situation is\ndeveloping with the Oroville Dam auxiliary spillway.",
    "* At 210 PM AST, dam operators reported the Guajataca Dam is failing",
    "* At 420 PM CDT, water continues to erode one bank of the Rapidan\nDam causing the Blue Earth River to bypass the dam uncontrolled.",
    "* At 454 PM EDT, emergency management reported flash flooding in\nCarter County. High flow of water from Watauga Dam will continue.",
    "* WHAT...Flooding caused by upstream dam release is occurring.",
    "HAZARD...Life threatening flash flooding due to a partial breach of Hilliards Pond dam.",
    "Emergency management reported water is flowing over the dam along Smith Brother's Lake southwest of Claxton, Georgia, and is flooding nearby areas.",
    "THE THREAT FOR EARTHEN POND DAM BREAKS REMAINS HIGH.",
    "HOWEVER THE DAM REMAINS IN A WEAKENED STATE.",
    "* IMPACTS...Record flooding from the release of water over Oxford Dam and Lookout Shoals Dam.",
    "...FLASH FLOOD EMERGENCY FOR the Cedar River below the Chapel Dam...",
    "Runoff upstream that is coming out of Elgo Dam due to rainfall and snow melt will continue.",
    "At 323 PM CDT, local law enforcement reported that the Osmond levee has broke.",
    "Emergency declared at Lake Wilson Dam. Failure is imminent.",
    "The dam could give way at any time.",
    "The gates of the dam were opened.",
    "La represa de Guajataca esta fallando.",
    "La represa falló.",
    "La represa ha fallado.",
    "El dique se rompió.",
    "El dique se ha roto.",
    "Spotters reported back levee over-topping on the eastbank of Plaquemines Parish.",
    "Levees could breech.",
    "Edenville Dam is no longer holding.",
    "The failure is no longer a threat only to Edenville Dam; Sanford Dam is failing too.",
    "Edenville Dam failed, and there is no indication that Sanford Dam can hold.",
    "The dam is leaking.",
    "A sinkhole opened at the dam.",
    "The dam is cracking and unstable.",
    "The levee has been undermined.",
    "The dam has a hole in it.",
    "The dam is in imminent danger.",
    "The dam cannot hold.",
    "The levee will not hold much longer.",
    "Water is topping the dam.",
    // Missed until December 28, 2026, among all first warnings for a dam or levee failure since 2007.
    "AT 830 AM CDT...THERE IS A FLOOD PROTECTION BREECH AT LINDEN AVENUE...EAST OF 4TH STREET SOUTH.",
    "* A SMALL BREACH HAS DEVELOPED IN THE ARCADIA CANAL APPROXIMATELY 6 MILES WEST OF ASHTON, IDAHO",
    "* AT 1015 PM EDT THE PUBLIC REPORTED REPORTED DAWSON'S POND HAD FAILED CAUSING FLOODING ON HIGHWAY 21",
    "AT 518 PM EST...FLOODING WAS REPORTED NEAR THE FAIRFIELD AND BOLIVAR AREAS DUE TO ICE JAMMING AND A LEVY BREAK.",
    "* AT 701 AM CDT...THE MISSOURI RIVER WAS BEGINNING TO TOP THE LEVEE WEST OF WATSON MISSOURI.",
    "THE BIRDS POINT NEW MADRID FLOODWAY LEVEE HAS BEEN ACTIVATED.",
    "REPORTED THAT A LEVEE ALONG THE WEST SIDE OF THE\nWABASH RIVER...2 TO 3 MILES NORTHEAST OF SAINT FRANCISVILLE...MAY\nFAIL THIS AFTERNOON OR EVENING.",
    "THE GRDA REPORTED THE FLOODGATES ON THE HUDSON DAM (GRDA REFERS TO THIS AS KERR DAM) WERE TO BE OPENED.",
    "Maui County officials are continuing evacuations in the Haiku and Pauwela areas down slope of the Kaupakalua Dam.",
    "THE WATER RELEASE FROM THE LUIS LEON RESERVOIR WILL CONTINUE TODAY.",
    // Orders and messages of local authorities, 2001 to 2026.
    "GREENWOOD COUNTY EMERGENCY MANAGEMENT IS REQUESTING ALL RESIDENTS BELOW FALL RIVER DAM TO EVACUATE IMMEDIATELY.",
    "A DIKE HAS BEEN BREACHED IN SAWYER. RESIDENTS OF SAWYER ARE REQUESTED TO EVACUATE.",
    "THE CLASS 1 EMERGENCY AT LAKE TAHOMA WILL CONTINUE UNTIL DAM INSPECTORS EVALUATE THE DAM DURING DAYLIGHT HOURS.",
    "PLEASE BE ADVISED THAT THE CONDITIONS AT THE LOLLIE LEVEE HAVE DETERIORATED IN THE LAST HOUR.",
    "BEAVER DAM GATES WILL BE OPEN TO 7 FEET.",
    "THE U.S. ARMY CORPS OF ENGINEERS IS INCREASING THE WATER FLOW FROM TABLE ROCK DAM.",
    "LCRA to open Mansfield Dam floodgates on 7/18.",
    "THIS RAIN MAY RESULT IN INTERNAL FLOODING OR TOP THE LEVY IN THE CITY OF HOUSTON.",
  ])("yes: %s", (text) => expect(said(text)).not.toBeNull());
  it.each([
    "For the Connecticut River...including Montague, Northampton, Holyoke Dam, Holyoke, Springfield, Thompsonville, Hartford...",
    "* WHERE...Pequannock River below Macopin Dam.",
    "* IMPACTS...At 7.0 feet, Flood stage. The park above Falls Village Dam begins to flood. Water also begins to flow over Millville Dam.",
    "* IMPACTS...At 683.0 feet, Lock and Dam 3 may end operations.",
    "- Some locations that will experience flooding include...\nAndrews, Murphy, Hiawasse Dam, Hayesville.",
    "* For more information on lake levels or dam releases, people are\nencouraged to visit https://lakes.duke-energy.com",
    "Sanford dam was reported as intact. If the water behind the dam happened to be released, flooding would follow.",
    "There is no threat of failure at the dam.",
    "Dam failure is no longer expected.",
    "Reports of a dam failure are false.",
    "A beaver dam broke along the creek.",
    "An ice dam gave way on the river.",
    "Flash flooding is ongoing. Be aware of road failures.",
    "The dam is no longer in danger of failing.",
    "The dam is not in imminent danger.",
    "Water releases from Edenville Dam have stopped.",
    "The threat of dam failure has ended.",
    "The dam failure warning has been cancelled.",
    "Normal releases from the dam continue.",
    "A power failure was reported near Edenville Dam.",
    "Hoover Dam Road is flooded and has washed out.",
    "La represa no está fallando.",
    "This is not related to the possible overtopping of the Hesperia Dam.",
    "This is a drill. Edenville Dam has failed.",
    "- Some locations that will experience flooding include...\nLake Charles, Canal Point, Clear Lake and Big Pond.",
    "Water flows out of Clear Lake. A power failure was reported near the canal.",
    "Embankment Road is flooded.",
    "WHILE THE SITUATION CONTINUES TO REMAIN STABLE, EMERGENCY OFFICIALS ARE CONTINUING TO MONITOR THE DAM AS WATER IS RELEASED TODAY.",
    "THE UNNAMED EARTHEN DAM NORTH OF PIPERS GAP ROAD IS NO LONGER A THREAT FOR DAM FAILURE. SIGNIFICANT FLOODING OR DAM FAILURE IS NO LONGER EXPECTED.",
    "THE EVACUATION ORDER HAS BEEN LIFTED. WILEY WILSON CONTINUES TO HAVE ROTATING SHIFTS MONITORING THE DAM AND SPILLWAY.",
    "THE BLUE RIDGE LAKE DAM HAS BEEN INSPECTED. THE DAM IS SAFE.",
    "DUE TO A TECHNOLOGICAL FAILURE AT TOM STEED RESERVOIR...CUSTOMERS ARE ASKED TO CONSERVE WATER.",
    "A wildfire is burning out of control. Residents below Peterson Dam should evacuate immediately.",
    "The failure of a beaver dam is causing flooding.",
  ])("no: %s", (text) => expect(said(text)).toBeNull());
  it("knows a pond or canal from a dam or levee: the page doesn't call it one", () => {
    expect(damTalk("At 1015 PM the public reported Dawson's Pond had failed.")!.other).toBe(true);
    expect(damTalk("At 757 AM the failure of Fitchville Pond Dam was reported.")!.other).toBe(false);
  });
  it("quotes the sentence that says it, without the weather service's headings", () => {
    expect(said("* Flash Flood Warning for...\nA Dam Break on the Pigeon River below Walters Dam in...\nWestern Cocke County in east Tennessee...")).toBe("A Dam Break on the Pigeon River below Walters Dam.");
    expect(said("...FLOOD WARNING FOR THE FAILURE OF HILLIARDS POND DAM...\n\n* WHAT...Flooding caused by a dam or levee failure is occurring.")).toBe("Flooding caused by a dam or levee failure is occurring.");
    // Its heading speaks of the dam, and only places follow.
    expect(said("FLOODING BELOW A FAILING DAM IN...EAST CENTRAL NICHOLAS COUNTY IN SOUTHEASTERN WEST VIRGINIA.")).toMatch(/FAILING DAM/);
    expect(said(`The dam is failing ${"and more ".repeat(60)}`)!.length).toBeLessThan(270);
  });
});

const dam = (name: string, lon: number, over: Partial<Dam> = {}): Dam => ({ name, lon, lat: 33.56, also: [], river: "Salt River", near: false, ...over });
const square = { type: "Polygon" as const, coordinates: [[[-111.6, 33.5], [-111.5, 33.5], [-111.5, 33.6], [-111.6, 33.6], [-111.6, 33.5]]] };
const WORLD = { west: -180, south: -80, east: 180, north: 80 };
describe("which dams are marked", () => {
  const all = [dam("Stewart Mountain Dam", -111.54), dam("Saddleback", -111.55), dam("Cypress Lake Dam", -111.55), dam("Walters", -111.4), dam("Upper", -111.52), dam("Loiza Dam", -111.51, { also: ["Carraizo Dam"] }), dam("Stewart Mountain Dam", -90)];
  const names = (text: string, view = WORLD, list = all) => damsToMark(list, [{ geometry: square, text }], view).map((d) => `${d.name} ${d.lon}`);
  it("the one the warning names, the nearest of two with that name", () => expect(names("SRP was releasing approximately 6500 cfs from Stewart Mountain Dam.")).toEqual(["Stewart Mountain Dam -111.54"]));
  it("also when it stands outside of the outline, 10 km up the river, or under its other name", () => {
    expect(names("The failure of Walters Dam is imminent.")).toEqual(["Walters -111.4"]);
    expect(names("The spillway of Carraizo Dam is open and releasing water.")).toEqual(["Loiza Dam -111.51"]);
  });
  it("none in its place: when it's out of the picture, not in the list, has no name, or is a levee or a farm pond", () => {
    expect(names("failure of Stewart Mountain Dam", { ...WORLD, west: -111.53 })).toEqual([]);
    for (const text of ["imminent failure of Kaupakalua Dam", "Flooding caused by upstream dam release is occurring.", "A Levee Failure on the Green River", "A Dam Failure of a farm pond at the head of Joes Fork"]) expect(names(text)).toEqual([]);
  });
  it("a longer name isn't the shorter one in it, and 'the upper dam' isn't one called Upper", () => {
    expect(names("failure of the Little Cypress Lake Dam")).toEqual([]);
    expect(names("failure of the Cypress Lake Dam")).toEqual(["Cypress Lake Dam -111.55"]);
    expect(names("The upper dam is failing.")).toEqual([]);
  });
  it("a dam that's only a place's name in the same warning isn't marked", () => expect(names("The failure of Walters Dam is imminent.\n\n* Locations impacted include...\nStewart Mountain Dam.")).toEqual(["Walters -111.4"]));
  it("the main dam, not each of its dikes", () => {
    const douglas = [dam("Douglas Dam", -111.55, { also: ["Douglas Lake"] }), dam("Douglas Dam - Saddle Dam No. 9", -111.49, { also: ["Douglas Lake"] })];
    expect(names("excessive water release from the Douglas Dam", WORLD, douglas)).toEqual(["Douglas Dam -111.55"]);
  });
  it("without the word Dam only by its whole name, after 'failure of', where one alone can be meant", () => {
    const lure = [dam("Lake Lure Dam", -111.55), dam("Lure", -111.52)];
    for (const text of ["FLASH FLOOD WARNING FOR THE FAILURE OF LAKE LURE ON THE BROAD RIVER", "The failure of Lake Lure is imminent."]) expect(names(text, WORLD, lure)).toEqual(["Lake Lure Dam -111.55"]);
    // Two of that name, too far away, a longer name, or only near it.
    expect(names("the failure of Lake Lure", WORLD, [...lure, dam("Lake Lure", -111.5)])).toEqual([]);
    expect(names("the failure of Lake Lure", WORLD, [dam("Lake Lure Dam", -90)])).toEqual([]);
    expect(names("the failure of Lake Lure Village levee", WORLD, lure)).toEqual([]);
    expect(names("A dam failure. Lake Lure is flooded.", WORLD, lure)).toEqual([]);
  });
  it("two in one sentence", () => {
    const two = [dam("Secord Dam", -111.55), dam("Smallwood Dam", -111.52)];
    expect(names("high flows are being passed through Secord and Smallwood Dams.", WORLD, two)).toHaveLength(2);
  });
  it("none without an outline", () => expect(damsToMark(all, [{ geometry: null, text: "failure of Walters Dam" }], WORLD)).toEqual([]));
});

it("a dam's name with its river, as far as they're known", () => {
  const t = translator("en");
  expect(damName(dam("Stewart Mountain Dam", 0), t)).toBe("Stewart Mountain Dam, on Salt River");
  expect(damName(dam("Allen", 0, { river: "Kelsey Cr", near: true }), t)).toBe("Allen (dam), near Kelsey Cr");
  expect(damName(dam("Lake Lynn Dam", 0, { river: "" }), t)).toBe("Lake Lynn Dam");
  expect(damName(dam("Oroville", 0, { river: "Feather River" }), translator("es"))).toBe("Oroville (presa), en Feather River");
});

it("the list has names, rivers and places, and never how a dam was graded", () => {
  const rows = JSON.parse(readFileSync(`public${DAMS_FILE}`, "utf8")) as [number, number, string, string, string?][];
  expect(rows.length).toBeGreaterThan(15_000);
  for (const r of rows) {
    expect(r.length === 4 || r.length === 5).toBe(true);
    expect(r.slice(2).join("|")).not.toMatch(/(^|\|)(poor|fair|unsatisfactory|satisfactory|not rated)(\||$)/i);
  }
  expect(rows.find((r) => r[2] === "Edenville Dam")!.slice(0, 4)).toEqual([-84.3883, 43.8167, "Edenville Dam", "Tittabawassee River"]);
});
