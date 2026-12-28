import { describe, expect, it } from "vitest";
import "../i18n/all";
import { normalizeAlert, type RawAlertFeature } from "../alerts";
import { readPush } from "../push/message";
import { noteNews, packNews, readMessage } from "../server/push/news";
import { statementHeadline } from "../statement-headline";
import { UNIT_PRESETS } from "../weather/units";
import { warningNotification } from "./engine";
import list from "./statement-headline-checks.json";
import type { WatchConfig } from "./types";

const NOW = Date.parse("2026-12-25T09:10:00Z");
const issued = "Special Weather Statement issued December 25 at 4:06AM EST by NWS Greenville-Spartanburg SC";
const raw = (NWSheadline?: string, event = "Special Weather Statement") =>
  ({
    geometry: null,
    properties: { id: "s1", event, headline: issued, sent: "2026-12-25T04:06:00-05:00", effective: "2026-12-25T04:06:00-05:00", expires: "2026-12-25T09:00:00-05:00", ends: null, messageType: "Alert", severity: "Moderate", description: "Roads remain wet.", areaDesc: "Rabun", affectedZones: ["https://api.weather.gov/zones/forecast/GAZ010"], parameters: NWSheadline ? { NWSheadline: [NWSheadline] } : {} },
  }) as unknown as RawAlertFeature;
const HOME = { id: "home", name: "Home", lat: 34.88, lon: -83.4 };
const cfg = (lang?: string) => ({ settings: { enabled: true, level: "all", watchCurrent: false }, places: [HOME], rules: [], units: UNIT_PRESETS.imperial, drone: { altitudeM: 0, profileId: "" }, lang }) as unknown as WatchConfig;
const says = (a: ReturnType<typeof normalizeAlert>, lang?: string) => warningNotification({ a, event: a.id, level: 0 }, [a], HOME, "here", NOW, cfg(lang));
const sent = (f: RawAlertFeature) => {
  const m = readPush(packNews(noteNews({}, readMessage(f as Parameters<typeof readMessage>[0], NOW), NOW)!, NOW));
  if (m.kind !== "warn") throw new Error("no warning");
  return m.alert;
};

// Android: StatementHeadlineTest.java.
describe("what a Special Weather Statement is about", () => {
  it.each(list.checks)("$says", ({ nws, text, areas, says }) => expect(statementHeadline(nws, text, areas)).toBe(says));

  it("is in its notification, from the page and from our server", () => {
    const f = raw("PATCHY BLACK ICE THIS MORNING");
    for (const a of [normalizeAlert(f), sent(f)]) {
      expect(says(a).body).toMatch(/^Until .+\. Patchy black ice this morning$/);
      expect(says(a, "es").title).toBe("Comunicado especial del tiempo: Home");
      expect(says(a, "es").body).toMatch(/Patchy black ice this morning$/);
    }
  });

  it("is where it is without a headline: the title and the end say the rest", () => {
    for (const a of [normalizeAlert(raw()), sent(raw())]) expect(says(a).body).toMatch(/\. Rabun$/);
    const other = raw("WIND ADVISORY IN EFFECT", "Wind Advisory");
    expect(normalizeAlert(other).headline).toBe("WIND ADVISORY IN EFFECT");
    expect(sent(other).headline).toBe("Rabun");
  });
});
