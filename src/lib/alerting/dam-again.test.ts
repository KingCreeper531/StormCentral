import { expect, it } from "vitest";
import { normalizeAlert, type RawAlertFeature } from "../alerts";
import checks from "./dam-again-checks.json";
import { hasRisen, noteSurge } from "./surge-again";
import { dangerLevel, newsFor, remember, type Told } from "./told";

const START = Date.parse("2020-05-19T21:00:00Z");
const bulletin = (now: number, line: string) =>
  normalizeAlert({
    geometry: null,
    properties: {
      id: `m${now}`,
      event: "Flash Flood Warning",
      sent: new Date(now).toISOString(),
      expires: new Date(START + 12 * 3_600_000).toISOString(),
      ends: new Date(START + 12 * 3_600_000).toISOString(),
      description: `HAZARD...${line}\n\nSOURCE...Radar.`,
      parameters: { VTEC: ["/O.CON.KDTX.FF.W.0003.000000T0000Z-200520T0900Z/"], flashFloodDamageThreat: ["CONSIDERABLE"] },
    },
  } as unknown as RawAlertFeature);

it.each(checks.stories)("a flash flood warning: $name", ({ looks }) => {
  const told: Told = { ends: {}, levels: {}, rang: {} };
  const rings = (looks as [number, string, boolean][]).map(([hours, line]) => {
    const now = START + hours * 3_600_000;
    const news = newsFor(told, [bulletin(now, line)], "home", now, dangerLevel, hasRisen);
    for (const n of news) {
      remember(told, n);
      noteSurge(told, n, now);
    }
    return news.length > 0;
  });
  expect(rings).toEqual(looks.map((l) => l[2]));
});

it("goes from here on for one told before this was noted", () => {
  const told: Told = { ends: {}, levels: {} };
  const look = (hours: number, line: string) => newsFor(told, [bulletin(START + hours * 3_600_000, line)], "home", START + hours * 3_600_000, dangerLevel, hasRisen);
  remember(told, look(0, "Flash flooding from a dam failure.")[0]!);
  expect(look(1, "Flash flooding from a dam failure.")).toEqual([]);
  expect(look(2, "Flash flooding from a dam failure.")).toEqual([]);
});
