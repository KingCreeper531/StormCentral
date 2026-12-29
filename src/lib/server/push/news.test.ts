import { describe, expect, it } from "vitest";
import { warningNotification } from "../../alerting/engine";
import type { WatchConfig } from "../../alerting/types";
import stories from "../../alerting/warning-checks.json";
import "../../i18n/all";
import { readPush, type PushMessage } from "../../push/message";
import { inForce, isWarning, kindBit, noteNews, packNews, readMessage, type News, type NwsMessage, type ToldAreas } from "./news";
import { squareAt } from "./squares";

type Props = NwsMessage["properties"];
interface Story {
  name: string;
  messages: Record<string, Props>;
  checks: { at: string; places: Record<string, string[]>; tells: Record<string, string[]> }[];
  level?: "all";
  noted?: object;
}

const zone = (name: string) => `https://api.weather.gov/zones/forecast/${name}`;
/** A whole tenth of a degree at a time: [west, south, east, north]. */
const box = ([w, s, e, n]: [number, number, number, number]) => ({ type: "Polygon" as const, coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });

const NOW = Date.parse("2026-12-23T18:00:00Z");
let made = 0;
const message = (event: string, more: Partial<Props> = {}, geometry: NwsMessage["geometry"] = null): NwsMessage => ({
  geometry,
  properties: {
    id: `urn:oid:${++made}`,
    event,
    sent: "2026-12-23T17:59:00Z",
    effective: "2026-12-23T17:59:00Z",
    expires: "2026-12-23T19:00:00Z",
    ends: more.expires ?? "2026-12-23T19:00:00Z",
    messageType: "Alert",
    headline: `${event} issued December 23`,
    ...more,
  } as Props,
});
const vtec = (action: string, number: string, more: Partial<Props> = {}) => ({ ...more, parameters: { ...more.parameters, VTEC: [`/O.${action}.${number}.261223T1759Z-261223T1900Z/`] } });
const news = (told: ToldAreas, f: NwsMessage, now = NOW) => {
  const m = readMessage(f, now);
  return m.over ? null : noteNews(told, m, now);
};

describe("the shared stories", () => {
  // Each place as a zone of its own, and each check as one look at every message out by then.
  const usable = ([...stories.real, ...stories.made] as unknown as Story[]).filter((s) => !s.noted);

  it.each(usable)("$name", ({ messages, checks, level }) => {
    const places = [...new Set(checks.flatMap((c) => Object.keys(c.places)))];
    const zones = Object.fromEntries(places.map((p, i) => [p, `SCZ00${i + 1}`]));
    const told: ToldAreas = {};
    for (const { at, places: listed, tells } of checks) {
      const now = Date.parse(at);
      const names = [...new Set(Object.values(listed).flat())];
      const out = names.map((name) => ({ geometry: null, properties: { ...messages[name]!, affectedZones: places.filter((p) => listed[p]?.includes(name)).map((p) => zone(zones[p]!)) } }));
      for (const again of [false, true]) {
        const found = inForce(out.map((f) => readMessage(f, now))).flatMap((m) => noteNews(told, m, now) ?? []).filter((n) => level === "all" || isWarning(n.m.a));
        const heard = Object.fromEntries(places.map((p) => [p, found.filter((n) => n.codes!.includes(`forecast/${zones[p]}`)).map((n) => n.m.a.id)]));
        expect(heard).toEqual(Object.fromEntries(places.map((p) => [p, again ? [] : (tells[p] ?? []).map((name) => messages[name]!.id)])));
      }
    }
  });
});

describe("noteNews", () => {
  const storm = "KFFC.TO.W.0045";

  it("tells of a storm warning once, though its shape gets smaller", () => {
    const told: ToldAreas = {};
    const first = news(told, message("Tornado Warning", vtec("NEW", storm), box([-84.4, 33.6, -83.9, 34.1])))!;
    expect(first).toMatchObject({ event: "2026.KFFC.TO.W.0045", why: "new", level: 0 });
    expect(first.squares).toContain(squareAt(33.9, -84.1));
    expect(news(told, message("Tornado Warning", vtec("CON", storm), box([-84.2, 33.7, -83.9, 34.1])))).toBeNull();
  });

  it("tells of it again where it gets more dangerous, all over, and only once", () => {
    const told: ToldAreas = {};
    news(told, message("Tornado Warning", vtec("NEW", storm), box([-84.4, 33.6, -83.9, 34.1])));
    const worse = { ...vtec("CON", storm, { parameters: { tornadoDamageThreat: ["CATASTROPHIC"] } }) };
    expect(news(told, message("Tornado Warning", worse, box([-84.2, 33.7, -83.9, 34.1])))).toMatchObject({ why: "worse", level: 3, squares: expect.arrayContaining([squareAt(33.9, -84.1)]) });
    expect(news(told, message("Tornado Warning", worse, box([-84.1, 33.7, -83.9, 34.1])))).toBeNull();
    // Back to an ordinary one, and up again: known.
    expect(news(told, message("Tornado Warning", vtec("CON", storm), box([-84.1, 33.7, -83.9, 34.1])))).toBeNull();
    expect(news(told, message("Tornado Warning", worse, box([-84.1, 33.7, -83.9, 34.1])))).toBeNull();
  });

  it("tells of a flood warning drawn further out only there", () => {
    const told: ToldAreas = {};
    const flood = "KTAE.FF.W.0062";
    news(told, message("Flash Flood Warning", vtec("NEW", flood), box([-84.4, 30.4, -84.1, 30.6])));
    const wider = news(told, message("Flash Flood Warning", vtec("EXA", flood), box([-84.4, 30.4, -83.6, 30.6])))!;
    expect(wider.why).toBe("wider");
    expect(wider.squares).toContain(squareAt(30.5, -83.7));
    expect(wider.squares).not.toContain(squareAt(30.5, -84.3));
  });

  it("tells of a watch or winter warning only the zones that are new", () => {
    const told: ToldAreas = {};
    const winter = "KGSP.WS.W.0009";
    const zones = (...names: string[]) => ({ affectedZones: names.map(zone) });
    expect(news(told, message("Winter Storm Warning", vtec("NEW", winter, zones("SCZ001", "SCZ002"))))!.codes).toEqual(["forecast/SCZ001", "forecast/SCZ002"]);
    expect(news(told, message("Winter Storm Warning", vtec("CON", winter, zones("SCZ001", "SCZ002"))))).toBeNull();
    expect(news(told, message("Winter Storm Warning", vtec("EXA", winter, zones("SCZ003"))))).toMatchObject({ why: "wider", codes: ["forecast/SCZ003"] });
    expect(news(told, message("Winter Storm Warning", vtec("CON", winter, zones("SCZ003", "SCZ001"))))).toBeNull();
  });

  it("isn't about cancelled, ended, replaced or test ones", () => {
    const quiet: NwsMessage[] = [
      message("Tornado Warning", { ...vtec("CAN", storm), messageType: "Cancel" }),
      message("Tornado Warning", vtec("EXP", storm)),
      message("Tornado Warning", { ...vtec("NEW", storm), replacedBy: "https://api.weather.gov/alerts/urn:oid:2" }),
      message("Tornado Warning", { ...vtec("NEW", storm), expires: "2026-12-23T17:59:59Z" }),
      message("Test Message"),
      message("Tornado Warning", { parameters: { VTEC: ["/T.NEW.KFFC.TO.W.0045.261223T1759Z-261223T1900Z/"] } }),
    ];
    for (const f of quiet) expect(readMessage({ ...f, geometry: box([-84.4, 33.6, -83.9, 34.1]) }, NOW).over).toBe(true);
  });
});

describe("inForce", () => {
  const read = (...all: NwsMessage[]) => inForce(all.map((f) => readMessage(f, NOW))).map((m) => [m.a.id, m.codes]);

  it("leaves of several messages about one storm the last", () => {
    const shape = box([-84.4, 33.6, -83.9, 34.1]);
    const first = message("Tornado Warning", vtec("NEW", "KFFC.TO.W.0045"), shape);
    const last = message("Tornado Warning", vtec("CON", "KFFC.TO.W.0045", { sent: "2026-12-23T18:00:00Z" }), shape);
    expect(read(first, last)).toEqual([[last.properties.id, []]]);
    // Nothing at all once the last one cancels it.
    expect(read(first, { ...last, properties: { ...last.properties, messageType: "Cancel" } })).toEqual([]);
  });

  it("leaves a message for many zones those that no later one names", () => {
    const zones = (...names: string[]) => ({ affectedZones: names.map(zone) });
    const first = message("Wind Advisory", vtec("NEW", "KGSP.WI.Y.0009", zones("SCZ001", "SCZ002")));
    const last = message("Wind Advisory", vtec("CAN", "KGSP.WI.Y.0009", { sent: "2026-12-23T18:00:00Z", messageType: "Cancel", ...zones("SCZ002") }));
    expect(read(first, last)).toEqual([[first.properties.id, ["forecast/SCZ001"]]]);
  });

  it("follows messages without an event number by the ones they name", () => {
    const first = message("Special Weather Statement", {}, box([-84.4, 33.6, -83.9, 34.1]));
    const last = message("Special Weather Statement", { sent: "2026-12-23T18:00:00Z", references: [{ identifier: first.properties.id!, sent: first.properties.sent }] }, box([-84.2, 33.6, -83.9, 34.1]));
    expect(read(first, last)).toEqual([[last.properties.id, []]]);
  });
});

describe("a dam that fails under a flash flood warning", () => {
  const at = (line: string) => message("Flash Flood Warning", vtec("CON", "KDTX.FF.W.0003", { description: `HAZARD...${line}\n\nSOURCE...Radar.`, parameters: { flashFloodDamageThreat: ["CONSIDERABLE"] } }), box([-84.5, 43.5, -84, 44]));
  it("is news once to those who were told of the rain", () => {
    const told: ToldAreas = {};
    const why = (line: string) => news(told, at(line))?.why;
    const dam = "Life threatening flash flooding from the failure of Edenville Dam.";
    expect([why("Flash flooding caused by heavy rain."), why("Flash flooding from the possible failure of Edenville Dam."), why(dam), why(dam)]).toEqual(["new", undefined, "worse", undefined]);
  });
  it("is news too where a warning has no outline", () => {
    const told: ToldAreas = {};
    const why = (line: string) => news(told, { ...at(line), geometry: null, properties: { ...at(line).properties, affectedZones: [zone("MIZ047")] } })?.why;
    expect([why("Flash flooding caused by heavy rain."), why("Flash flooding from the failure of Miller Dam."), why("Flash flooding from the failure of Miller Dam.")]).toEqual(["new", "worse", undefined]);
  });
  it("isn't to those who were told before this was noted", () => {
    const told: ToldAreas = {};
    news(told, at("Flash flooding from a dam failure."));
    for (const { parts } of Object.values(told)) for (const p of parts) delete p.dam;
    expect(news(told, at("Flash flooding from a dam failure."))).toBeNull();
  });
});

describe("packNews", () => {
  const packed = (f: NwsMessage) => JSON.parse(packNews(news({}, f)!, NOW)) as Record<string, unknown>;

  it("takes a flood's own line along where the headline doesn't say where the water comes from", () => {
    const flood = (line: string, tag: string, headline?: string) =>
      message("Flash Flood Warning", vtec("NEW", "KOUN.FF.W.0070", { description: `HAZARD...${line}\n\nSOURCE...Radar.`, parameters: { flashFloodDamageThreat: [tag], ...(headline && { NWSheadline: [headline] }) } }), box([-98, 35, -97, 36]));
    const levee = "Life threatening flash flooding from a levee failure.";
    const f = flood(levee, "CATASTROPHIC", "FLASH FLOOD EMERGENCY FOR THE CITY OF ROCK VALLEY");
    expect(packed(f).l).toBe(`HAZARD...${levee}`);
    const { alert: a } = readPush(packNews(news({}, f)!, NOW)) as Extract<PushMessage, { kind: "warn" }>;
    const says = (lang: "en" | "es") => warningNotification({ a, event: "e", level: 3 }, [a], { id: "home", name: "Rock Valley", lat: 35.5, lon: -97.5 }, "home", NOW, { lang, settings: {} } as unknown as WatchConfig).body;
    expect(says("es")).toContain("Inundaciones repentinas que ponen en peligro la vida, por la rotura de un dique.");
    expect(says("en")).toContain("FLASH FLOOD EMERGENCY FOR THE CITY OF ROCK VALLEY");
    // The headline is the line itself.
    expect(packed(flood(levee, "CONSIDERABLE")).l).toBeUndefined();
  });

  it("says all a phone needs to decide and to show it", () => {
    const f = message(
      "Flash Flood Warning",
      vtec("NEW", "KTAE.FF.W.0062", { description: "This is a PARTICULARLY DANGEROUS\nSITUATION, until\nfurther notice.", expires: "2026-12-23T21:30:00Z", onset: "2026-12-23T18:30:00Z", parameters: { flashFloodDamageThreat: ["CATASTROPHIC"] } }),
      box([-84.41234, 30.4, -84.1, 30.6]),
    );
    expect(packed(f)).toEqual({
      v: 1,
      t: "warn",
      k: "2026.KTAE.FF.W.0062",
      i: f.properties.id,
      e: "Flash Flood Warning",
      s: Date.parse("2026-12-23T17:59:00Z") / 1000,
      o: Date.parse("2026-12-23T18:30:00Z") / 1000,
      x: Date.parse("2026-12-23T21:30:00Z") / 1000,
      d: 3,
      // It has an end, whatever its text says.
      f: 2 | 4,
      h: "",
      g: [[30.4, -84.412, 30.4, -84.1, 30.6, -84.1, 30.6, -84.412, 30.4, -84.412]],
      at: NOW,
    });
  });

  it("says which emergencies are by their words only", () => {
    const flood = (description: string, parameters = {}) => packed(message("Flash Flood Warning", vtec("NEW", "KGSP.FF.W.0070", { description, parameters }), box([-82, 35.8, -81.8, 36]))).m;
    expect(flood("Note that a flash flood\nemergency remains in place for Mitchell and Avery Counties")).toBe(2);
    for (const own of ["...FLASH FLOOD EMERGENCY FOR SWANNANOA RIVER VALLEY...", "This is a FLASH\nFLOOD EMERGENCY for Roswell. Seek higher ground now!", "At 605 PM EDT, FLASH FLOOD EMERGENCY FOR SOUTH SHORE AREA.\n\nEmergency management reported"]) expect(flood(own)).toBeUndefined();
    expect(flood("A flash flood emergency remains", { flashFloodDamageThreat: ["CATASTROPHIC"] })).toBeUndefined();
    expect(flood("A flash flood emergency remains", { NWSheadline: ["FLASH FLOOD EMERGENCY FOR ROSWELL"] })).toBeUndefined();
    for (const none of ["Flash flooding is expected.", "...FLASH FLOOD EMERGENCY FOR HAYWOOD COUNTY IS CANCELLED...", "a Flash Flood Emergency may be issued."]) expect(flood(none)).toBeUndefined();
    const tornado = (description: string) => packed(message("Tornado Warning", vtec("CON", "KPAH.TO.W.0133", { description }), box([-88.8, 36.6, -88.2, 36.9]))).m;
    expect([tornado("A tornado emergency remains in effect for Benton."), tornado("...TORNADO EMERGENCY FOR Mayfield..."), tornado("HAS ISSUED A\n\n* TORNADO EMERGENCY FOR...\n  CENTRAL MADISON COUNTY")]).toEqual([1, undefined, undefined]);
  });

  it("sends an emergency that's only named as 3, which phones check, and one that may still come as none", () => {
    const flood = (description: string) => JSON.parse(JSON.stringify(packed(message("Flash Flood Warning", vtec("NEW", "KGSP.FF.W.0070", { description, parameters: { flashFloodDamageThreat: ["CONSIDERABLE"] } }), box([-82, 35.8, -81.8, 36])))));
    expect(flood("Notably, a flash flood emergency remains in effect for Jackson County.")).toMatchObject({ d: 3, f: 2, m: 2 });
    // Older phones don't ring at night for one with an n.
    expect(flood("Notably, a flash flood emergency remains in effect for Jackson County.")).not.toHaveProperty("n");
    const later = flood("Major flooding will be likely and a Flash Flood Emergency will be issued.");
    expect(later).toMatchObject({ d: 2, f: 64 });
    expect(later).not.toHaveProperty("m");
  });

  it("names zones and counties, and fire weather zones apart, since they share names", () => {
    const zones = ["forecast/SCZ001", "county/SCC063", "fire/SCZ001", "marine-nonsense"].map((z) => `https://api.weather.gov/zones/${z}`);
    expect(packed(message("Red Flag Warning", { affectedZones: zones }))).toMatchObject({ z: ["SCZ001", "SCC063"], y: ["SCZ001"] });
  });

  it("names earlier messages when there is no event number to know it by", () => {
    const references = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ identifier: `urn:oid:old${n}`, sent: "2026-12-23T17:00:00Z" }));
    expect(packed(message("Special Weather Statement", { references, affectedZones: [zone("SCZ001")] })).r).toEqual([3, 4, 5, 6, 7].map((n) => `urn:oid:old${n}`));
    expect(packed(message("Wind Advisory", vtec("CON", "KGSP.WI.Y.0009", { references, affectedZones: [zone("SCZ001")] }))).r).toBeUndefined();
  });

  it("leaves the area out when it wouldn't fit, and says so", () => {
    const ring = Array.from({ length: 400 }, (_, i) => [-84 + Math.cos(i / 63.7) / 2, 33 + Math.sin(i / 63.7) / 2]);
    const f = message("Flood Warning", { headline: "Ä".repeat(500) }, { type: "Polygon", coordinates: [[...ring, ring[0]!]] });
    const text = packNews(news({}, f)!, NOW);
    const all = JSON.parse(text) as Record<string, unknown>;
    expect(all.p).toBe(1);
    expect(all.g).toBeUndefined();
    expect((all.h as string).length).toBeLessThanOrEqual(160);
    expect(Buffer.byteLength(text)).toBeLessThan(3900);
  });
});

it("gives each kind in the settings a bit", () => {
  expect(["Tornado Warning", "Severe Thunderstorm Watch", "Flash Flood Warning", "Hurricane Warning", "Winter Storm Warning", "Excessive Heat Warning", "High Wind Warning", "Red Flag Warning", "Air Quality Alert"].map(kindBit)).toEqual([1, 2, 4, 8, 16, 32, 64, 128, 256]);
});

it("reads a message without zones, headline or event line", () => {
  const f = { geometry: null, properties: { id: "x", event: "Child Abduction Emergency", sent: "2026-12-23T17:59:00Z", effective: "", expires: "2026-12-23T19:00:00Z" } } as unknown as NwsMessage;
  const m = readMessage(f, NOW);
  expect(m).toMatchObject({ headline: "", codes: [], rings: null, over: false });
  // For nowhere: for nobody.
  expect(noteNews({}, m, NOW) satisfies News | null).toBeNull();
});
