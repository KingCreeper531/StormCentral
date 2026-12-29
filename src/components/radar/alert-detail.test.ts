import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import { canadaVersion } from "@/lib/canada-details";
import type { AlertTextResponse } from "@/lib/feeds/alerts";
import { loadRivers } from "@/lib/flood-part";
import "@/lib/i18n/all";
import { translator } from "@/lib/i18n/core";
import * as rivers from "@/lib/rivers";
import type { PathTown } from "@/lib/storm-path";
import { DEFAULT_LOCATION } from "@/store/app-store";
import { useStormPathStore } from "@/store/storm-path-store";
import { AlertDetail, Areas } from "./alert-detail";

const shown = vi.hoisted(() => ({ lang: "en" as "en" | "es" }));
vi.mock("@/lib/i18n/use-t", async (real) => ({ ...(await real<object>()), useLang: () => shown.lang, useT: () => translator(shown.lang) }));

// A page drawn on a server never has the part that comes later: here it's given what a browser gets.
vi.mock("@/lib/flood-part", async (real) => ({ ...(await real<object>()), useRivers: () => rivers }));

const NOW = Date.parse("2026-12-23T16:38:00-08:00");
/** NWS Hanford's Freeze Warning of 23 December 2026: replaced at 4:36 PM, and still on NOAA's hazard map two minutes later. */
const FREEZE: WeatherAlert = {
  id: "urn:oid:2.49.0.1.840.0.2be8b37e5d565ddba2ec1b40590283fcd962cd2b.001.2", event: "Freeze Warning", headline: null, severity: "Moderate", urgency: "Expected", certainty: "Likely",
  sent: "2026-12-23T08:55:00-08:00", effective: "2026-12-23T08:55:00-08:00", onset: "2026-12-24T02:00:00-08:00", expires: "2026-12-24T09:00:00-08:00", ends: "2026-12-24T09:00:00-08:00",
  areaDesc: "", sender: "NWS Hanford CA", description: "", instruction: null, hazards: {}, tags: [], color: "#483d8b", rank: 40, motion: null, geometry: null, source: "nws", lean: true,
};
const SINCE = "The National Weather Service has since updated or ended this one.";

function detail(full: Partial<AlertTextResponse>, alert = FREEZE) {
  const client = new QueryClient();
  client.setQueryData(["alertText", FREEZE.id], { alert: { ...alert, lean: false, description: "Sub-freezing temperatures as low as 29 expected." }, text: null, ...full });
  return renderToString(createElement(QueryClientProvider, { client }, createElement(AlertDetail, { alert, own: false, now: NOW, timeZone: "America/Los_Angeles" })));
}

describe("a warning's full text", () => {
  it("says first of all when the NWS has replaced it: the map's list is minutes late", () => {
    const html = detail({ replaced: true });
    expect(html).toContain(SINCE);
    expect(html.indexOf(SINCE)).toBeLessThan(html.indexOf("Sub-freezing"));
  });

  it("gives no arrival of a storm whose warning may be over", () => {
    // Twenty kilometers west of the place, coming at it.
    const storm: WeatherAlert = { ...FREEZE, event: "Severe Thunderstorm Warning", motion: { headingDeg: 90, speedKt: 40, positions: [[DEFAULT_LOCATION.lon - 0.22, DEFAULT_LOCATION.lat]], time: new Date(NOW).toISOString() } };
    expect(detail({ replaced: false }, storm)).toContain("It can be here any minute.");
    expect(detail({ replaced: true }, storm)).not.toContain("It can be here any minute.");
  });

  it("leaves the time to the page's tracking, but never without saying that it can be any minute in the warned area", () => {
    const storm: WeatherAlert = { ...FREEZE, event: "Tornado Warning", motion: { headingDeg: 90, speedKt: 40, positions: [[DEFAULT_LOCATION.lon - 0.22, DEFAULT_LOCATION.lat]], time: new Date(NOW).toISOString() } };
    const card = (props: { own: boolean; tracked: boolean }, alert = storm) => {
      const client = new QueryClient();
      client.setQueryData(["alertText", FREEZE.id], { alert: { ...alert, lean: false, description: "x" }, text: null, replaced: false });
      return renderToString(createElement(QueryClientProvider, { client }, createElement(AlertDetail, { alert, now: NOW, timeZone: "America/Los_Angeles", ...props })));
    };
    expect(card({ own: true, tracked: true })).toContain("It can be here any minute.<");
    expect(card({ own: true, tracked: true })).not.toContain("The middle of the storm");
    expect(card({ own: false, tracked: true })).not.toContain("any minute");
    expect(card({ own: true, tracked: true }, { ...storm, event: "Flash Flood Warning" })).not.toContain("any minute");
  });

  describe("with towns on the storm's path", () => {
    const at = (min: number) => NOW + min * 60_000;
    const storm = (age: number): WeatherAlert => ({ ...FREEZE, event: "Severe Thunderstorm Warning", motion: { headingDeg: 90, speedKt: 40, positions: [[DEFAULT_LOCATION.lon - 0.5, DEFAULT_LOCATION.lat]], time: new Date(at(-age)).toISOString() } });
    const town = (name: string, size: number, minutes: number, here = false): PathTown => ({ name, size, minutes, here, at: at(minutes), lat: 10 + minutes, lon: 10 });
    const html = (age: number, towns: PathTown[]) => {
      // What the server's drawing of a page reads of the store.
      useStormPathStore.getInitialState().towns = { [FREEZE.id]: towns };
      const out = detail({ replaced: false }, storm(age)).replace(/<!-- -->/g, "").replace(/\u202f/g, " ");
      useStormPathStore.getInitialState().towns = {};
      return out;
    };

    it("names those the storm is over first, as now, then the nearest and the biggest, and says that they aren't all", () => {
      const out = html(5, [town("Hamlet", 2, 0, true), town("Bigtown", 0, 30), ...Array.from({ length: 9 }, (_, i) => town(`Middleton ${i}`, 1, 10 + i))]);
      expect(out).toContain("It can be there any minute. The times are for the middle of the storm.");
      expect(out.indexOf("Middleton 0")).toBeLessThan(out.indexOf("Bigtown"));
      expect(out.indexOf("Bigtown")).toBeLessThan(out.indexOf("Middleton 1"));
      expect(out).toContain("middle about 5:08 PM");
      expect(out).toContain("and 3 more");
      // A hamlet the storm is over isn't pushed out by a town half an hour away.
      expect(out.indexOf("Hamlet")).toBeLessThan(out.indexOf("Middleton 0"));
      expect(out).toContain("Everywhere in the warned area can be hit, not only in these places.");
      expect(out).not.toMatch(/in \d+ min/);
      expect(html(5, [town("Hamlet", 2, 0, true)])).toMatch(/Hamlet<\/span><span[^>]*>now</);
    });
    it("doesn't list the place itself again, whose line stands above", () => {
      const out = html(5, [town("Norman", 1, 20), town("Bigtown", 0, 30)]);
      expect(out).toContain("It can be here any minute.");
      expect(out).toContain(">Bigtown<");
      expect(out).not.toContain(">Norman<");
    });
    it("gives no clock time from an old motion line", () => {
      const out = html(16, [town("Bigtown", 0, 30)]);
      expect(out).toMatch(/Bigtown<\/span><span[^>]*>any minute</);
      expect(out).not.toContain("middle");
    });
    it("comes after what the warning says and what to do", () => {
      const out = html(5, [town("Bigtown", 0, 30)]);
      expect(out.indexOf("Sub-freezing")).toBeLessThan(out.indexOf("It can be here any minute."));
      expect(out.indexOf("Full text")).toBeLessThan(out.indexOf("It can be there any minute."));
    });
  });

  it("stays, without a word about loading, when asking again fails", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const queryKey = ["alertText", FREEZE.id];
    client.setQueryData(queryKey, { alert: { ...FREEZE, lean: false, description: "Sub-freezing temperatures as low as 29 expected." }, text: null, replaced: false });
    await client.fetchQuery({ queryKey, queryFn: () => Promise.reject(new Error("no signal")) }).catch(() => {});
    const html = renderToString(createElement(QueryClientProvider, { client }, createElement(AlertDetail, { alert: FREEZE, own: false, now: NOW, timeZone: "America/Los_Angeles" })));
    expect(html).toContain("Sub-freezing");
    expect(html).not.toContain("load the full text");
  });

  it("says nothing of the kind of one that stands, or when an older server doesn't know", () => {
    expect(detail({ replaced: false })).not.toContain(SINCE);
    expect(detail({})).toContain("Sub-freezing");
    expect(detail({})).not.toContain(SINCE);
  });
});

const EVENING = Date.parse("2026-12-24T02:00:00Z");
function facts(headingDeg: number, speedKt: number) {
  const alert = {
    id: "a", event: "Severe Thunderstorm Warning", source: "nws", color: "#f90", hazards: {}, tags: [], geometry: null, areaDesc: "Cleveland, OK", description: "", instruction: null,
    onset: null, expires: "2026-12-24T02:45:00Z", ends: null, sent: "2026-12-24T01:45:00Z", effective: "2026-12-24T01:45:00Z",
    motion: { headingDeg, speedKt, time: "2026-12-24T01:45:00Z", positions: [[-97, 35]] },
  } as unknown as WeatherAlert;
  const html = renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AlertDetail, { alert, own: false, now: EVENING, timeZone: "America/Chicago" })));
  return /Storm motion<\/dt><dd[^>]*>([^<]*)/.exec(html)?.[1]?.replace(/\s/g, " ");
}

it("says where a warning's storm is going by compass point, not in degrees", () => {
  expect(facts(45, 30)).toBe("NE at 35 mph");
  expect(facts(272, 30)).toBe("W at 35 mph");
  expect(facts(0, 0)).toBe("Stationary");
});

describe("whether a warning holds for the place", () => {
  const box = (west: number, east: number) => ({ type: "Polygon" as const, coordinates: [[west, east, east, west, west].map((x, i) => [DEFAULT_LOCATION.lon + x, DEFAULT_LOCATION.lat + (i === 1 || i === 0 || i === 4 ? -0.3 : 0.3)])] });
  const say = (geometry: WeatherAlert["geometry"], more: Partial<WeatherAlert> = {}, props: object = {}) => {
    const alert: WeatherAlert = { ...FREEZE, lean: false, description: "Text.", event: "Severe Thunderstorm Warning", geometry, sent: "2026-12-24T00:30:00Z", expires: "2099-01-01T00:00:00Z", ends: "2099-01-01T00:00:00Z", ...more };
    return renderToString(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AlertDetail, { alert, own: false, now: NOW, timeZone: "America/Chicago", ...props }))).replace(/\u00a0/g, " ");
  };
  const OUTLINE = "The outline is the area warned, not the storm itself.";

  it("says inside, outside and how far, or at its edge", () => {
    expect(say(box(-0.3, 0.3))).toContain("Your place is inside this warning");
    expect(say(box(0.3, 0.6))).toMatch(/You are outside this warning, 1\d(\.\d)? mi from its edge/);
    expect(say(box(0.005, 0.6))).toContain("Your place is right at the edge of this warning");
    expect(say(box(0.3, 0.6))).toContain(OUTLINE);
  });
  it("doesn't put a place outside its own warning", () => {
    expect(say(box(0.005, 0.6), {}, { own: true })).not.toMatch(/outside|edge of/);
  });
  it("speaks of the area for a watch, and for a warning that's over", () => {
    expect(say(box(0.3, 0.6), { event: "Tornado Watch" })).toContain("is outside the area it covers.");
    const over = say(box(0.3, 0.6), { expires: "2013-05-20T20:00:00Z", ends: "2013-05-20T20:00:00Z" });
    expect(over).toContain("is outside the warning area.");
    expect(over).not.toContain("You are outside");
  });
  it("says nothing without an outline, or in the dialog that has said it", () => {
    expect(say(null)).not.toMatch(/inside|outside/);
    expect(say(box(0.3, 0.6), {}, { whole: true })).not.toContain("You are outside");
  });
});

it("says that Environment Canada's text is in English to whoever reads the app in Spanish", () => {
  const html = (lang: "en" | "es") => {
    shown.lang = lang;
    return renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AlertDetail, { alert: { ...FREEZE, source: "eccc", description: "Heavy rain." }, own: false, now: NOW, timeZone: "America/Toronto" })));
  };
  expect(html("en")).not.toContain("is in English here");
  expect(html("es")).toContain("está aquí en inglés");
  shown.lang = "en";
});

describe("one of Canada's alerts, for somebody who reads French", () => {
  const RAIN = {
    ...FREEZE, id: "eccc-QC-RFW-abc", event: "Rainfall Warning", sender: "Environment and Climate Change Canada", areaDesc: "Quebec", description: "Rain, at times heavy.", source: "eccc", lean: false,
  } as WeatherAlert;
  const show = async (french: object | "fails" | null, langs = ["fr-CA", "en"], lang: "en" | "es" = "en") => {
    shown.lang = lang;
    vi.stubGlobal("navigator", { language: langs[0], languages: langs });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false } } });
    const queryKey = ["canada-french", RAIN.id, canadaVersion(RAIN)];
    if (french === "fails") await client.fetchQuery({ queryKey, queryFn: () => Promise.reject(new Error("404")) }).catch(() => {});
    else if (french) client.setQueryData(queryKey, french);
    const html = renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(AlertDetail, { alert: RAIN, own: false, now: NOW, timeZone: "America/Toronto" })));
    shown.lang = "en";
    vi.unstubAllGlobals();
    return html;
  };
  const FRENCH = { name: "Avertissement de pluie", areaDesc: "Québec", text: "Pluie parfois forte." };
  const MISSING = "The French text of this version can&#x27;t be had right now";

  it("shows Environment Canada's own name, regions and text, marked as French", async () => {
    const html = await show(FRENCH);
    for (const words of Object.values(FRENCH)) expect(html).toMatch(new RegExp(`lang="fr"[^>]*>${words}<`));
    expect(html).not.toContain("Rain, at times heavy.");
    expect(html).not.toContain(MISSING);
    expect(await show(FRENCH, ["fr"], "es")).not.toContain("En inglés:");
  });
  it("keeps the English text until then, and says so when the French one can't be had", async () => {
    const waiting = await show(null);
    expect(waiting).toContain("Rain, at times heavy.");
    expect(waiting).not.toContain(MISSING);
    const without = await show("fails");
    expect(without).toContain("Rain, at times heavy.");
    expect(without).toContain(MISSING);
    expect(without).toContain("https://meteo.gc.ca/fr/");
    expect(without).not.toContain('lang="fr"');
  });
  it("keeps each of Canada's lines a line: it breaks none in the middle of a sentence", async () => {
    const lines = "Quoi :\nQuantité totale de 20 à 40 cm de neige. Accumulations plus élevées possibles par endroits.\nVisibilité considérablement réduite en raison de la neige forte et de la poudrerie.\nDes fermetures de routes sont probables.";
    expect(await show({ ...FRENCH, text: lines })).toContain(lines);
  });
  it("stays English for everybody else", async () => {
    const english = await show(FRENCH, ["en-CA", "fr"]);
    expect(english).toContain("Rain, at times heavy.");
    expect(english).not.toMatch(/lang="fr"|meteo\.gc\.ca/);
    expect(await show(FRENCH, ["es-MX"], "es")).toContain("El texto de Environment Canada está aquí en inglés.");
  });
});

describe("what is happening", () => {
  const SHASTA = "* WHAT...Heavy snow expected above 3000 feet. Winds gusting as\nhigh as 55 mph.\n\n* WHERE...Areas above 3000 feet in Siskiyou County.\n\n* WHEN...From 1 AM to 10 PM PST Saturday.";
  const HEADLINE = "WINTER STORM WARNING WILL EXPIRE AT 4 AM PST EARLY THIS MORNING... ...WINTER STORM WARNING REMAINS IN EFFECT FROM 1 AM TO 10 PM PST SATURDAY";
  const WHAT = "Heavy snow expected above 3000 feet. Winds gusting as high as 55 mph.";
  const words = (over: object, props: object = {}, lang: "en" | "es" = "en") => {
    shown.lang = lang;
    const alert = { ...FREEZE, event: "Winter Storm Warning", headline: HEADLINE, description: SHASTA, ends: "2026-12-26T22:00:00-08:00", expires: "2026-12-26T22:00:00-08:00", lean: false, ...over } as WeatherAlert;
    const html = renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AlertDetail, { alert, own: true, now: NOW, timeZone: "America/Los_Angeles", ...props })));
    shown.lang = "en";
    return html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
  };

  it("comes before the capitals, which began with another warning's end, and nothing is left out of the text", () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const said = words({}, { whole: true, hideTitle: true });
    expect(said).toMatch(/^\|Issued 8:55 AM PST\|Heavy snow expected above 3000 feet\. Winds gusting as high as 55 mph\.\|WINTER STORM WARNING WILL EXPIRE/);
    expect(said).toContain(`* WHAT...${WHAT}\n\n* WHERE...Areas above 3000 feet`);
    // Radar's own: the few lines it shows at first go on where that ends.
    const radar = words({});
    expect(radar.indexOf(WHAT)).toBeLessThan(radar.indexOf("WILL EXPIRE"));
    expect(radar).toMatch(/\|\* WHERE\.\.\.Areas above/);
    vi.useRealTimers();
  });
  const SAFETY = "Persons should delay all travel if possible. If travel is absolutely\nnecessary, drive with extreme caution.";
  const FLOWING = "Persons should delay all travel if possible. If travel is absolutely necessary, drive with extreme caution.";
  it("is followed by what to do, before the agency's long text, and that once", () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const said = words({ instruction: SAFETY }, { whole: true, hideTitle: true });
    expect(said).toContain(`|${WHAT}|Safety instructions|${FLOWING}|`);
    expect(said.split(FLOWING)).toHaveLength(2);
    expect(said.indexOf(FLOWING)).toBeLessThan(said.indexOf("WILL EXPIRE"));
    // Radar's card has the other warnings there first, and opens with a press.
    expect(words({ instruction: SAFETY })).toContain("Full text and safety instructions");
    expect(words({ instruction: SAFETY }, { whole: true }, "es").split(FLOWING)).toHaveLength(2);
    vi.useRealTimers();
  });
  it("where our own line says what to do, the agency's stays below its text: not twice in a row", () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const tornado = { event: "Tornado Warning", headline: null, hazards: { tornado: "RADAR INDICATED" }, description: "At 838 AM PST, a storm was over Chico.\n\nHAZARD...Tornado.", instruction: "TAKE COVER NOW! Move to a basement." };
    const said = words(tornado, { whole: true, hideTitle: true }, "es");
    expect(said.indexOf("Move to a basement.")).toBeGreaterThan(said.indexOf("a storm was over Chico"));
    vi.useRealTimers();
  });
  it("is said to be in English once, before the first English words", () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const said = words({}, { whole: true, hideTitle: true }, "es");
    expect(said.match(/En inglés:/g)).toHaveLength(1);
    expect(said.indexOf("En inglés:")).toBeLessThan(said.indexOf(WHAT));
    vi.useRealTimers();
  });
  it("an update keeps the time the warning was issued, as the sheet and the list have it", () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    expect(words({ issued: "2026-12-23T05:12:00-08:00" }, { whole: true, hideTitle: true })).toMatch(/^\|Issued 5:12 AM PST\|/);
    vi.useRealTimers();
  });
  it("in a replay from before there were storm reports, doesn't say that there were none", () => {
    const reports = { reports: [], spotters: 0 };
    expect(words({}, { now: Date.parse("1999-05-04T00:30:00Z"), reports })).toContain("Storm reports don't go back this far.".replace("'", "&#x27;"));
    expect(words({}, { now: Date.parse("2004-05-23T00:30:00Z"), reports })).toContain("No storm reports inside this warning yet");
  });
  it("is the hazard of a tornado warning", () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const said = words({ event: "Tornado Warning", headline: null, hazards: { tornado: "RADAR INDICATED" }, description: "At 838 AM PST, a storm was over Chico.\n\nHAZARD...Tornado and quarter size hail.\n\nSOURCE...Radar indicated rotation." }, { whole: true, hideTitle: true });
    expect(said).toMatch(/^\|Issued 8:55 AM PST\|Tornado and quarter size hail\.\|/);
    vi.useRealTimers();
  });
  it("isn't said of a warning that's over", () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-27T12:00:00-08:00"), toFake: ["Date"] });
    expect(words({}, { whole: true })).toMatch(/PST[^|]*\|WINTER STORM WARNING WILL EXPIRE/);
    vi.useRealTimers();
  });
});

describe("a river's flood, opened", () => {
  const text = "...The Flood Warning continues for the following rivers in New Jersey...\n\nPassaic River At Little Falls affecting Essex County.\n\n* WHAT...Major flooding is forecast.\n\n* WHERE...Passaic River at Pine Brook.\n\n* WHEN...Until further notice.\n\n* ADDITIONAL DETAILS...\n- At 4:30 AM EST Friday the stage was 20.0 feet.\n- Forecast...The river is expected to rise to a crest of 21.1 feet early tomorrow afternoon.\n- Flood stage is 19.0 feet.";
  const alert: WeatherAlert = { ...FREEZE, event: "Flood Warning", headline: "FLOOD WARNING REMAINS IN EFFECT UNTIL FURTHER NOTICE", sent: "2026-12-25T05:10:00-05:00", onset: "2026-12-25T05:10:00-05:00", expires: "2026-12-25T17:30:00-05:00", ends: null, vtec: "/O.CON.KPHI.FL.W.0012.000000T0000Z-000000T0000Z/", description: text, lean: false } as WeatherAlert;
  const words = (props: object, a = alert) =>
    renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(AlertDetail, { alert: a, own: true, now: Date.parse("2026-12-25T06:30:00-05:00"), timeZone: "America/New_York", ...props }))).replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replace(/[\u00a0\u202f]/g, " ");
  it("has one's own river before the list of all of them, and says until when once", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-25T06:30:00-05:00"), toFake: ["Date"] });
    await loadRivers();
    const said = words({ whole: true, hideTitle: true });
    expect(said).toContain("|Water level, 4:30 AM EST|20.0 ft|Highest, early tomorrow afternoon|21.1 ft|Flooding begins at|19.0 ft|");
    expect(said.indexOf("20.0 ft")).toBeLessThan(said.indexOf("Little Falls"));
    // The sheet around it says so; here only the agency's own text does.
    expect(said.match(/until further notice/gi)).toHaveLength(1);
    // Nor who sent it, above: which office of theirs it was comes after the text.
    expect(said).toMatch(/^\|Issued 5:10 AM EST\|/);
    expect(said.indexOf("NWS Hanford CA")).toBeGreaterThan(said.indexOf("Flood stage is 19.0 feet"));
    expect(words({})).toMatch(/NWS Hanford CA\|Issued 5:10 AM EST, until further notice/);
    expect(words({ whole: true }, { ...alert, headline: "FLOOD WARNING REMAINS IN EFFECT UNTIL FURTHER NOTICE FOR THE PASSAIC RIVER" })).toContain("FOR THE PASSAIC RIVER");
    vi.useRealTimers();
  });
});

it("puts a long list of counties behind its number, and leaves a short one as it is", () => {
  const areas = (n: number) => renderToStaticMarkup(createElement(Areas, { text: Array.from({ length: n }, (_, i) => `County ${i}`).join("; ") }));
  expect(areas(12)).not.toContain("<details");
  expect(areas(82)).toMatch(/<summary[^>]*>For 82 counties or areas<\/summary><p[^>]*>County 0; .*County 81</);
});
