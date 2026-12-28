import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { qk } from "@/hooks/queries";
import type { WeatherAlert } from "@/lib/api/types";
import { setTimePrefs } from "@/lib/clock";
import { setClock } from "@/lib/feeds/true-time";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import "@/lib/i18n/all";
import { hazardColor } from "@/lib/alerts";
import { translator } from "@/lib/i18n/core";
import * as allWarnings from "./all-warnings";
import { useRadarData, type RadarData } from "./use-radar-data";
import { allWarningsCode, WarningsTab } from "./warnings-tab";

const shown = vi.hoisted(() => ({ lang: "en" as "en" | "es" }));
vi.mock("@/lib/i18n/use-t", async (real) => ({ ...(await real<object>()), useLang: () => shown.lang, useT: () => translator(shown.lang) }));

/** Wednesday 19 April 2023, 7:35 PM in Norman. */
const NOW = Date.parse("2023-04-20T00:35:00Z");
const box = (lat: number, lon: number) => [[lon - 0.3, lat - 0.3], [lon + 0.3, lat - 0.3], [lon + 0.3, lat + 0.3], [lon - 0.3, lat + 0.3], [lon - 0.3, lat - 0.3]];
/** Where it lies alone doesn't tell its zone (lib/zone-by-place). */
const PIERRE = { ...DEFAULT_LOCATION, lat: 44.37, lon: -100.35, name: "Pierre, SD" };
const warning: WeatherAlert = {
  id: "w", event: "Tornado Warning", headline: null, severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent: "2023-04-19T19:21:00-05:00", effective: "2023-04-19T19:21:00-05:00",
  expires: "2023-04-19T20:00:00-05:00", ends: "2023-04-19T20:00:00-05:00", areaDesc: "Cleveland, OK", sender: "NWS Norman OK", description: "", instruction: null, hazards: {}, tags: [], color: "#f00", rank: 120, motion: null,
  geometry: { type: "Polygon", coordinates: [box(PIERRE.lat, PIERRE.lon)] },
};

/** What the list on Radar says, on a device in New York, before the forecast has loaded unless its zone is given. */
function list(source: "gps" | "search", forecast?: string, place = PIERRE) {
  vi.stubEnv("TZ", "America/New_York");
  setTimePrefs({ clock: "24" });
  setTimePrefs({ clock: "auto" });
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const store = useAppStore.getInitialState();
  store.location = { ...place, source };
  store.radar = { ...store.radar, warningsView: "list" };
  const client = new QueryClient();
  const answer = { alerts: [warning], updated: new Date(NOW).toISOString() };
  client.setQueryData(qk.localAlerts(store.location), answer);
  client.setQueryData(qk.nationalAlerts, answer);
  if (forecast) client.setQueryData(qk.forecast(store.location), { timezone: forecast });
  const Page = () => createElement(WarningsTab, { data: useRadarData({ map: null, chasersOpen: false }), selectedId: null, onFocus: () => {} });
  return renderToString(createElement(QueryClientProvider, { client }, createElement(Page))).replace(/[\u202f\u00a0]/g, " ");
}

describe("Radar's list of warnings", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("has the times the warning on the page has, in the same zone", () => {
    expect(list("search")).toContain("Until 8:00 PM CDT");
    expect(list("gps")).toContain("Until 9:00 PM EDT");
    expect(list("gps", undefined, { ...PIERRE, lon: -99.9 })).toContain("Until 8:00 PM CDT");
    expect(list("gps", "America/Chicago")).toContain("Until 8:00 PM CDT");
  });
});

const T0 = Date.UTC(2026, 11, 24);
/** The hazard map's list with nothing in it, whole and new. */
const wholeList = (answer: object = {}) => {
  const data = { alerts: [], updated: "", failed: [], ...answer };
  return { data: { ...data, answers: [data] }, sources: [{ data, dataUpdatedAt: T0, error: null, errorUpdateCount: 0, fetchStatus: "idle" }] };
};
type Lists = { national: object; nationalFailed?: boolean; warningsLoading?: boolean; warningsFailed?: boolean; partial?: boolean; lacking?: boolean; noOutline?: object[]; warnings?: object[]; listed?: object[]; list?: object | null; canada?: object; hazardsFailed?: boolean };
/** What the tab says with these lists, the nearby ones or the whole country's, as squares or as a list. `code`: whether that of the country's list is here. */
function said(alerts: Lists, view: object, { code = true, lang = "en" as "en" | "es", archived = false } = {}) {
  const data = {
    alerts: { warnings: [], noOutline: [], ranked: [], listed: [], list: wholeList(), canada: null, reportsFor: () => ({ reports: [] }), warningsLoading: false, warningsFailed: false, nationalFailed: false, hazardsFailed: false, error: null, ...alerts },
    radar: { warningsView: "squares", warningsScope: "nearby", ...view },
    setRadar: () => {}, now: T0, warningZone: "America/Chicago", archived, radiusKm: 400, placeName: "Norman", loc: PIERRE,
  } as unknown as RadarData;
  const client = new QueryClient();
  if (code) client.setQueryData(allWarningsCode.queryKey, allWarnings);
  shown.lang = lang;
  try {
    return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(WarningsTab, { data, selectedId: null, onFocus: () => {} })));
  } finally {
    shown.lang = "en";
  }
}

describe("the Warnings tab with nothing to list", () => {
  const views = [{}, { warningsScope: "all" }, { warningsView: "list" }];

  it("says the warnings are loading until they're here, however long that takes, and never that there are none", () => {
    for (const view of views) {
      const text = said({ national: { data: undefined, isLoading: true }, warningsLoading: true }, view);
      expect(text, JSON.stringify(view)).toContain("Loading NWS warnings");
      expect(text, JSON.stringify(view)).not.toMatch(/No (US )?(tornado|other)/);
    }
  });

  it("says what's missing instead of none while only the storm warnings could be had", () => {
    for (const view of [{}, { warningsView: "list" }]) {
      const text = said({ national: { data: { alerts: [] }, isLoading: false }, partial: true }, view);
      expect(text).toContain("Watches and county-wide alerts couldn&#x27;t be loaded.");
      expect(text).not.toMatch(/No (US )?tornado/);
    }
  });

  it("never says none, and that the map may be missing some, with a message nobody can read or a storm's warning without its outline", () => {
    for (const view of views) {
      const text = said({ national: { data: { alerts: [] }, isLoading: false }, lacking: true }, view);
      expect(text, JSON.stringify(view)).toContain("The map may be missing some warnings.");
      expect(text, JSON.stringify(view)).not.toMatch(/No (US )?(tornado|other)/);
    }
    // In the country's list by its counties, and counted.
    const all = said({ national: { data: { alerts: [] }, isLoading: false }, lacking: true, noOutline: [{ ...warning, id: "bare", geometry: null }] }, { warningsScope: "all" });
    expect(all).toContain("no outline");
    expect(all).toContain("All US (1)");
    expect(all).toContain("The map may be missing some warnings.");
    // Said once when another list couldn't be loaded either.
    const both = (view: object) => said({ national: { data: { alerts: [] }, isLoading: false }, lacking: true, hazardsFailed: true, noOutline: [{ ...warning, id: "bare", geometry: null }], ranked: [{ alert: warning, km: 0 }] } as never, view);
    expect(both({})).toContain("the map may be missing them");
    expect(both({})).not.toContain("The map may be missing some warnings.");
    expect(both({ warningsScope: "all" })).toContain("The map may be missing some warnings.");
    expect(both({ warningsScope: "all" })).not.toContain("the map may be missing them");
  });

  it("near Canada has both countries' storms under \"all\", counted, and says none of both only by both lists", () => {
    const both = (canada: object | null) => said({ national: { data: { alerts: [] }, isLoading: false }, ...(canada && { canada }) } as never, { warningsScope: "all" });
    const storms = [{ ...warning, id: "ca", source: "eccc", areaDesc: "Toronto" }];
    expect(both({ alerts: storms, storms, known: true })).toContain("US and Canada (1)");
    expect(both({ alerts: storms, storms, known: true })).toContain("from the US side only");
    expect(both({ alerts: [], storms: [], known: true })).toContain("No tornado, severe thunderstorm or flash flood warnings in the US or Canada right now.");
    expect(both({ alerts: [], storms: [], known: false })).not.toContain("or Canada");
    expect(both(null)).toContain("All US (0)");
  });

  it("says there are none once it knows", () => {
    for (const view of views) {
      const text = said({ national: { data: { alerts: [] }, isLoading: false } }, view);
      expect(text, JSON.stringify(view)).toMatch(/No (US )?tornado, severe thunderstorm or flash flood warnings/);
      expect(text, JSON.stringify(view)).not.toContain("Loading");
    }
  });
});

/** A kind of the hazard map's, over Pierre: its lean alerts carry no names of places. */
const hazard = (event: string, id: string, more: Partial<WeatherAlert> = {}) => ({ ...warning, id, event, severity: "Severe", areaDesc: "", color: hazardColor(event), rank: 30, expires: "2026-12-24T12:00:00Z", ends: "2026-12-24T18:00:00Z", ...more });

describe("every warning in the country", () => {
  const ALL = { warningsScope: "all" };
  const none = { data: { alerts: [] }, isLoading: false };
  const winter = [hazard("Winter Storm Warning", "w1", { rank: 42 }), hazard("Winter Storm Warning", "w2", { rank: 42 }), hazard("High Wind Watch", "h1"), hazard("Wind Advisory", "a1"), hazard("Wind Advisory", "a2")];
  const text = (...of: Parameters<typeof said>) => said(...of).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

  it("says which kinds there are none of, and still shows the others with their number", () => {
    const en = text({ national: none, listed: winter }, ALL);
    expect(en).toContain("All US (2)");
    expect(en).toContain("No tornado, severe thunderstorm or flash flood warnings in the US right now.");
    expect(en).toContain("|Other warnings (2)|");
    expect(en).toContain("|Winter Storm Warning|2 warnings|");
    expect(en).toContain("Also in effect: 1 watch and 2 advisories.");
    expect(en).toContain("Every warning of the National Weather Service in effect right now.");
    expect(en.indexOf("No tornado")).toBeLessThan(en.indexOf("Other warnings"));
    expect(en).not.toMatch(/No storm warnings|Every active/);
    const es = text({ national: none, listed: winter }, ALL, { lang: "es" });
    for (const part of ["Todo EE. UU. (2)", "No hay avisos de tornado, de tormenta eléctrica severa ni de inundaciones repentinas en EE. UU. en este momento.", "|Otros avisos (2)|", "|Aviso de tormenta invernal|2 avisos|", "También vigentes: 1 vigilancia y 2 advertencias.", "Todos los avisos vigentes del Servicio Nacional de Meteorología."]) expect(es).toContain(part);
  });

  it("the storms' squares come first, as ever, and count", () => {
    const en = text({ national: none, warnings: [{ ...warning, expires: "2026-12-24T01:00:00Z", ends: "2026-12-24T01:00:00Z" }], listed: winter }, ALL);
    expect(en).toContain("All US (3)");
    expect(en.indexOf("|Tornado Warning|")).toBeGreaterThan(-1);
    expect(en.indexOf("|Tornado Warning|")).toBeLessThan(en.indexOf("|Winter Storm Warning|"));
    expect(en).not.toContain("No tornado");
    // The same before the code of the others is here, and then no number and no "none".
    const early = text({ national: none, warnings: [warning], listed: winter }, ALL, { code: false });
    expect(early).toContain("|Tornado Warning|");
    expect(early).toContain("Loading the other kinds of warnings");
    expect(early).not.toMatch(/All US \(|\|No /);
  });

  it("draws the areas of no kind before it's opened", () => expect(said({ national: none, listed: winter }, ALL).match(/aria-expanded="false"/g)).toHaveLength(1));

  it("says what is missing instead of a number, in both languages", () => {
    const cases: [Lists, en: string, es: string][] = [
      [{ national: none, list: null }, `The other kinds of warnings aren't loaded: they're switched off under Layers, at "NWS warnings".`, "Los demás tipos de avisos no se cargan"],
      [{ national: none, list: { data: undefined, sources: [{ data: undefined, dataUpdatedAt: 0, error: new Error("x"), errorUpdateCount: 2, fetchStatus: "idle" }] }, hazardsFailed: true }, "The other kinds of warnings couldn't be loaded. Trying again automatically.", "No se pudieron cargar los demás tipos de avisos."],
      [{ national: none, list: wholeList({ failed: ["nws"] }), hazardsFailed: true }, "The other kinds of warnings couldn't be loaded. Trying again automatically.", "No se pudieron cargar los demás tipos de avisos."],
      [{ national: none, list: wholeList({ failed: ["nws"] }), listed: winter, hazardsFailed: true }, "This list may be old, or miss some warnings. Trying again automatically.", "Esta lista puede ser antigua o le pueden faltar avisos."],
      [{ national: none, list: wholeList({ asOf: T0 - 3_600_000 }), listed: winter }, "This list may be old, or miss some warnings. Trying again automatically.", "Esta lista puede ser antigua o le pueden faltar avisos."],
      [{ national: none, list: wholeList({ part: true }), listed: winter }, "Loading the other kinds of warnings", "Cargando los demás tipos de avisos"],
      [{ national: none, listed: winter, canada: { alerts: [], storms: [], known: false } }, "Not all of Canada's warnings could be checked yet. Some may be missing here.", "Aún no se pudieron revisar todos los avisos de Canadá."],
    ];
    for (const [lists, en, es] of cases) {
      const said = text(lists, ALL);
      expect(said).toContain(en);
      expect(said, en).not.toMatch(/(All US|US and Canada) \(|Every warning of|No other kinds|Also in effect|Other warnings \(/);
      // Said once.
      expect(said, en).not.toContain("so the map may be missing them");
      expect(text(lists, ALL, { lang: "es" })).toContain(es);
    }
  });

  it("without the country's list says nothing of its kinds, and still shows the others", () => {
    const failed = text({ national: { data: undefined, isLoading: false }, nationalFailed: true, warningsFailed: true, listed: winter }, ALL);
    expect(failed).toContain("|Winter Storm Warning|2 warnings|");
    expect(failed).not.toMatch(/No tornado|All US \(|Other warnings \(/);
  });

  it("stays whole when only the outlooks' list fails: those are no warnings", () => {
    const en = text({ national: none, listed: winter, hazardsFailed: true }, ALL);
    expect(en).toContain("All US (2)");
    expect(en).not.toContain("may be missing");
    expect(text({ national: none, listed: winter, hazardsFailed: true }, {})).toContain("so the map may be missing them");
  });

  it("with nothing at all says so", () => {
    const en = text({ national: none }, ALL);
    expect(en).toContain("All US (0)");
    expect(en).toContain("No other kinds of warnings right now.");
    expect(en).not.toContain("Also in effect");
  });

  it("a past day has only the storm-based ones, and says that", () => {
    const past = text({ national: none }, ALL, { archived: true });
    expect(past).toContain("No tornado, severe thunderstorm or flash flood warnings then");
    const one = text({ national: none, warnings: [warning], listed: winter }, ALL, { archived: true });
    expect(one).toContain("All US (1)");
    expect(one).toContain("Every storm-based NWS warning in effect then.");
    expect(one).not.toContain("Winter Storm Warning");
  });

  it("says where a kind is in few words", () => {
    const at = { codes: ["CA", "CT"], elsewhere: false, only: null, states: 2, provinces: 0, dc: false };
    const [group, sea] = [{ event: "High Wind Warning", warnings: [warning, warning], sea: false }, { event: "Gale Warning", warnings: [warning], sea: true }];
    const [en, es] = [translator("en"), translator("es")];
    expect(allWarnings.groupLine(group, at, en)).toBe("2 warnings in 2 states: CA, CT");
    expect(allWarnings.groupLine(group, at, es)).toBe("2 avisos en 2 estados: CA, CT");
    expect(allWarnings.groupLine(sea, at, en)).toBe("1 warning off 2 states: CA, CT");
    expect(allWarnings.groupLine(sea, at, es)).toBe("1 aviso frente a 2 estados: CA, CT");
    expect(allWarnings.groupLine(group, { ...at, codes: ["DC", "NS", "NY"], states: 1, provinces: 1, dc: true }, en)).toBe("2 warnings in 1 state, 1 province, and Washington, D.C.: DC, NS, NY");
    // One place by its name.
    for (const [code, inEn, offEs] of [["AK", "in Alaska", "frente a Alaska"], ["BC", "in British Columbia", "frente a Columbia Británica"], ["GU", "in Guam", "frente a Guam"]] as const) {
      expect(allWarnings.groupLine(group, { ...at, codes: [code], only: code }, en)).toBe(`2 warnings ${inEn}`);
      expect(allWarnings.groupLine(sea, { ...at, codes: [code], only: code }, es)).toBe(`1 aviso ${offEs}`);
    }
    // A number that would leave Puerto Rico out isn't told.
    expect(allWarnings.groupLine(group, { ...at, codes: ["PR", "VA"], states: 0, elsewhere: true }, en)).toBe("2 warnings: PR, VA, islands in the western Pacific");
    expect(allWarnings.groupLine(group, null, en)).toBe("2 warnings");
  });

  it("names an area by its part of a state, and Canada's by its own names", () => {
    const [en, es] = [translator("en"), translator("es")];
    const north = { ...hazard("High Wind Warning", "n"), geometry: { type: "Polygon", coordinates: [box(41.4, -120.2)] } } as WeatherAlert;
    expect(allWarnings.areaLine(north, en)).toBe("Northern California");
    expect(allWarnings.areaLine(north, es)).toBe("El norte de California");
    const off = { ...hazard("Gale Warning", "g"), geometry: { type: "Polygon", coordinates: [box(39.2, -73.2)] } } as WeatherAlert;
    expect(allWarnings.areaLine(off, en)).toMatch(/^Off (\w+ )?New Jersey$/);
    expect(allWarnings.areaLine(off, es)).toMatch(/^Frente (al \w+ de|a) Nueva Jersey$/);
    expect(allWarnings.areaLine({ ...north, id: "eccc-NS-1", source: "eccc", areaDesc: "Halifax; Truro" }, en)).toBe("NS: Halifax, Truro");
  });
});

describe("Radar's list near the border", () => {
  const now = Date.parse("2026-12-24T05:10:00Z");
  afterEach(() => {
    vi.useRealTimers();
    setClock(0, false);
    Object.assign(useAppStore.getInitialState(), { location: DEFAULT_LOCATION });
  });

  const statement = (lat: number, lon: number): WeatherAlert => ({ ...warning, id: "ca", source: "eccc", event: "Special Weather Statement", severity: "Minor", rank: 5, sent: "2026-12-24T01:00:00Z", expires: "2026-12-24T18:00:00Z", ends: "2026-12-25T06:00:00Z", areaDesc: "Metro", geometry: { type: "Polygon", coordinates: [box(lat, lon)] } });
  /** `canada`: Environment Canada's list; "failed" when it couldn't be had. */
  function near(at: { lat: number; lon: number }, canada: WeatherAlert[] | "failed", view: "list" | "squares", covered: boolean, unsure = false) {
    vi.useFakeTimers({ now, toFake: ["Date"] });
    const store = useAppStore.getInitialState();
    store.location = { ...at, name: "Here", source: "search" };
    store.radar = { ...store.radar, warningsView: view };
    const client = new QueryClient();
    const updated = new Date(now).toISOString();
    client.setQueryData(qk.localAlerts(store.location), { alerts: [], updated, covered });
    client.setQueryData(qk.nationalAlerts, { alerts: [], updated });
    client.setQueryData(["hazards", "eccc"], canada === "failed" ? { alerts: [], updated, failed: ["eccc"] } : { alerts: canada, updated, failed: [], ...(unsure && { unsure: true }) });
    const Page = () => createElement(WarningsTab, { data: useRadarData({ map: null, chasersOpen: false }), selectedId: null, onFocus: () => {} });
    return renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
  }
  const TORONTO = { lat: 43.7, lon: -79.4 };
  const BUFFALO = { lat: 42.89, lon: -78.88 };
  const none = /No tornado, severe thunderstorm or flash flood warnings within/;
  const noneUs = /No US tornado, severe thunderstorm or flash flood warnings within/;

  for (const view of ["list", "squares"] as const) {
    for (const [name, at, covered] of [["Toronto", TORONTO, false], ["Buffalo", BUFFALO, true]] as const) {
      it(`${view}: ${name} hears of a mild Canadian alert, and "none" only when Canada's list is here`, () => {
        const over = near(at, [statement(at.lat, at.lon)], view, covered);
        expect(over).toContain("Special Weather Statement");
        expect(over).not.toMatch(none);
        // Beside the place, not over it.
        expect(near(at, [statement(43.3, -80.3)], view, covered)).toContain("Special Weather Statement");
        expect(near(at, [], view, covered)).toMatch(none);
        const failed = near(at, "failed", view, covered);
        expect(failed).toMatch(noneUs);
        expect(failed).not.toMatch(none);
        // One on Canada's list that nobody can read: said beside another, and never "none".
        expect(over).not.toContain("may be missing some");
        expect(near(at, [statement(at.lat, at.lon)], view, covered, true)).toContain("The map may be missing some warnings.");
        const alone = near(at, [], view, covered, true);
        expect(alone).toContain("The map may be missing some warnings.");
        expect(alone).not.toMatch(/No (US )?tornado, severe thunderstorm or flash flood warnings/);
      });
    }
    it(`${view}: a phone whose clock is wrong still counts Canada's list as new`, () => {
      for (const hours of [2, -2]) {
        setClock(hours * 3_600_000, true);
        expect(near(TORONTO, [], view, false), `${hours} h`).toMatch(none);
      }
    });
    it(`${view}: in Bermuda and Berlin, and on both sides of Mexico's border, it only ever speaks for the US`, () => {
      for (const [lat, lon, covered] of [[32.3, -64.78, false], [52.52, 13.4, false], [32.52, -117.03, false], [31.69, -106.42, false], [25.87, -97.5, false], [32.72, -117.16, true]] as const) {
        const said = near({ lat, lon }, [], view, covered);
        expect(said).toMatch(noneUs);
        expect(said).not.toMatch(none);
      }
    });
  }
});
