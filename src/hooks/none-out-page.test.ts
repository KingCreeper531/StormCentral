import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import { setClock } from "@/lib/feeds/true-time";
import { destination } from "@/lib/geo";
import { officialNow } from "@/lib/opening";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { PageMode } from "./poll-as";
import { qk } from "./queries";
import { useOpening, type OpeningModel } from "./use-opening";

const NOW = Date.parse("2026-12-24T20:00:00Z");
const MIN = 60_000;
const NORMAN = { ...DEFAULT_LOCATION, name: "Norman, OK", lat: 35.22, lon: -97.44, source: "search" as const };
const TORONTO = { ...NORMAN, name: "Toronto", lat: 43.65, lon: -79.38 };
const DETROIT = { ...NORMAN, name: "Detroit", lat: 42.33, lon: -83.05 };
const [CAN, UNKNOWN] = ["An official warning can come any minute.", "An official warning can come any minute. Follow official warnings."];
const NONE = `${CAN} None is out for Norman right now.`;

const alert = (event: string, o: Partial<WeatherAlert> = {}): WeatherAlert => ({
  id: event, event, headline: null, severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent: "2026-12-24T19:40:00Z", effective: "2026-12-24T19:40:00Z", expires: "2026-12-24T20:30:00Z", ends: "2026-12-24T20:30:00Z",
  areaDesc: "", sender: "NWS", description: "", instruction: null, hazards: {}, tags: [], color: "#f00", rank: 120, motion: null, geometry: null, ...o,
});
/** Its edge half a kilometer east of the place. */
const beside = (p: { lat: number; lon: number }) => {
  const [w, e] = [destination(p, 90, 0.5).lon, p.lon + 0.6];
  return { type: "Polygon" as const, coordinates: [[[w, p.lat - 0.2], [e, p.lat - 0.2], [e, p.lat + 0.2], [w, p.lat + 0.2], [w, p.lat - 0.2]]] };
};

afterEach(() => {
  vi.useRealTimers();
  useAppStore.getInitialState().location = DEFAULT_LOCATION;
  setClock(0, false);
});

type List = { alerts?: WeatherAlert[]; age?: number; from?: "iem"; covered?: false; partial?: true; unread?: number; noOutline?: WeatherAlert[] } | null;
/** What stands beside a storm that comes in 20 minutes, on both pages. A client of its own each time: a tab knows only its own answers. */
function says({ own = {}, country = {}, canada, at = NORMAN }: { own?: List; country?: List; canada?: WeatherAlert[]; at?: typeof NORMAN }) {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  setClock(0, true);
  useAppStore.getInitialState().location = at;
  const said = (["daily", "severe"] as const).map((mode) => {
    const client = new QueryClient();
    const put = (key: readonly unknown[], list: List) => list && client.setQueryData(key, { alerts: [], updated: new Date(NOW - (list.age ?? 0) * MIN).toISOString(), ...list }, { updatedAt: NOW - (list.age ?? 0) * MIN });
    put(qk.localAlerts(at), own);
    put(qk.nationalAlerts, country);
    if (canada) client.setQueryData(["hazards", "eccc"], { alerts: canada, failed: [], updated: new Date(NOW).toISOString() });
    const storm = { id: "TLX-A", arrivesAt: NOW + 20 * MIN, etaMin: 20, level: 2, lat: at.lat, lon: at.lon - 0.2, headingDeg: 90, speedKt: 30, tvs: null, meso: null, maxHailIn: 1, maxDbz: 60 };
    client.setQueryData(["stormEta", Math.round(at.lat * 100) / 100, Math.round(at.lon * 100) / 100], { storms: [storm], updated: new Date(NOW).toISOString() });
    let m!: OpeningModel;
    const Page = () => ((m = useOpening()), null);
    renderToString(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: mode }, createElement(Page))));
    client.clear();
    expect(m.opening.kind).toBe("storm");
    const w = officialNow(m.opening, m.place, m.say)!;
    return `${w.now} ${w.more}`.trim();
  });
  expect(said[0]).toBe(said[1]);
  return said[0];
}

it("Daily and Radar say the same, and none only with both lists", () => {
  expect(says({})).toBe(NONE);
  expect(says({ country: null })).toBe(UNKNOWN);
  expect(says({ own: { partial: true } })).toBe(UNKNOWN);
  // With a message in either that nobody can read, or a storm's warning somewhere in the country that doesn't say where.
  expect(says({ own: { unread: 1 } })).toBe(UNKNOWN);
  expect(says({ country: { unread: 1 } })).toBe(UNKNOWN);
  expect(says({ country: { noOutline: [alert("Tornado Warning")] } })).toBe(UNKNOWN);
  expect(says({ own: { alerts: [alert("Tornado Watch")] } })).toBe(`${CAN} No warning is out for Norman right now.`);
  expect(says({ country: { alerts: [alert("Tornado Warning", { geometry: beside(NORMAN) })] } })).toBe("Tornado Warning right beside Norman. Follow official warnings.");
});

it("the archive that stands in for the country's list never says none, but still names a warning beside the place", () => {
  expect(says({ country: { from: "iem" } })).toBe(UNKNOWN);
  expect(says({ country: { from: "iem", alerts: [alert("Tornado Warning", { id: "iem-1", geometry: beside(NORMAN) })] } })).toBe("Tornado Warning right beside Norman. Follow official warnings.");
});

it("in Canada the US lists say nothing, and beside the border Canada's warning is named", () => {
  expect(says({ at: TORONTO, own: { covered: false } })).toBe(UNKNOWN);
  expect(says({ at: TORONTO, own: { covered: false }, canada: [] })).toBe(UNKNOWN);
  expect(says({ at: DETROIT, canada: [alert("Tornado Warning", { source: "eccc", geometry: beside(DETROIT) })] })).toBe("Tornado Warning right beside Detroit. Follow official warnings.");
});

it("a second tab goes by its own answers, with their age, whatever another one has", () => {
  expect(says({})).toBe(NONE);
  expect(says({ own: { age: 6 }, country: { age: 6 } })).toBe(`${CAN} None was out for Norman at the last check, 6 min ago.`);
  expect(says({ own: { age: 6, alerts: [alert("Tornado Warning", { expires: "2026-12-24T19:59:00Z", ends: "2026-12-24T19:59:00Z" })] }, country: { age: 6 } })).toMatch(/^The Tornado Warning for Norman ran until .* We couldn't check for a new one since /);
});
