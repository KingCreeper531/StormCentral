import { expect, it } from "vitest";
import { normalizeAlert, type RawAlertFeature } from "../alerts";
import checks from "./surge-again-checks.json";
import { hasRisen, noteSurge } from "./surge-again";
import { dangerLevel, newsFor, remember, type Told } from "./told";

const START = Date.parse("2022-09-26T21:10:00Z");
const bulletin = (now: number, feet: number) =>
  normalizeAlert({
    geometry: null,
    properties: {
      id: `m${now}`,
      event: "Storm Surge Warning",
      sent: new Date(now).toISOString(),
      expires: new Date(now + 8 * 3_600_000).toISOString(),
      ends: null,
      description: feet ? `* STORM SURGE\n  - Peak Storm Surge Inundation: The potential for ${feet - 1}-${feet} feet\n    above ground somewhere within surge prone areas` : "",
      parameters: { VTEC: ["/O.CON.KTBW.SS.W.1009.000000T0000Z-000000T0000Z/"] },
    },
  } as unknown as RawAlertFeature);

it.each(checks.stories)("a storm surge that rises: $name", ({ looks }) => {
  const told: Told = { ends: {}, levels: {}, rang: {} };
  const rings = (looks as [number, number, boolean][]).map(([hours, feet]) => {
    const now = START + hours * 3_600_000;
    const news = newsFor(told, [bulletin(now, feet)], "home", now, dangerLevel, hasRisen);
    for (const n of news) {
      remember(told, n);
      noteSurge(told, n, now);
    }
    return news.length > 0;
  });
  expect(rings).toEqual(looks.map((l) => l[2]));
});

it("goes from here on for one told before the heights were noted, or as one of many", () => {
  const told: Told = { ends: {}, levels: {} };
  const look = (hours: number, feet: number) => newsFor(told, [bulletin(START + hours * 3_600_000, feet)], "home", START + hours * 3_600_000, dangerLevel, hasRisen);
  remember(told, look(0, 5)[0]!);
  expect(look(7, 12)).toEqual([]);
  expect(look(8, 15)).toHaveLength(1);
  // "3 more warnings for your places" didn't say how high.
  noteSurge(told, look(8, 15)[0]!, START, false);
  expect(told.rang!["2022.KTBW.SS.W.1009@home"]![0]).toBe(12);
});

it("says nothing more to a screen reader, which goes by how it looks", () => {
  const told: Told = { ends: {}, levels: {} };
  remember(told, newsFor(told, [bulletin(START, 5)], "", START)[0]!);
  expect(newsFor(told, [bulletin(START + 8 * 3_600_000, 18)], "", START + 8 * 3_600_000)).toEqual([]);
});
