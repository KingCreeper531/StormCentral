/**
 * The storm-based warnings from Iowa State University's archive (IEM), for as long as the weather service's own list
 * can't be had. The archive reads the same messages as they're sent: on December 24, 2026 its list had 27 of 27 new ones
 * within about a minute of the weather service's. Only on our server, which asks once a minute at most for everybody.
 *
 * It never says that there are no warnings: it lacks special weather statements, and the words of the warnings.
 */
import { inNationalList } from "../alerts";
import type { AlertsResponse, WeatherAlert } from "../api/types";
import { parseIemWarnings, type IemSbwFeature } from "./iem-warnings";
import { cached } from "./cache";
import { isPast, trueNow } from "./true-time";
import { featuresOf, upstreamJson } from "./upstream";

const LIST = "https://mesonet.agron.iastate.edu/geojson/sbw.geojson";
/** A list made longer ago than this doesn't help. */
const TOO_OLD_MS = 5 * 60_000;
/** One this new may not have been in the archive yet when its list was made. */
const NEW_MS = 3 * 60_000;

interface Archived {
  alerts: WeatherAlert[];
  made: number;
}

const archived = (): Promise<Archived> =>
  cached(
    "alerts:archive",
    60_000,
    async () => {
      const raw = await upstreamJson<{ features?: IemSbwFeature[]; generated_at?: string }>(LIST, { timeoutMs: 5_000 });
      const features = featuresOf(raw);
      const made = Date.parse(raw.generated_at ?? "");
      // Some river is always in flood: an empty list is a broken one.
      if (!features.length || !(Math.abs(trueNow() - made) < TOO_OLD_MS)) throw new Error("not a current list of warnings");
      // By the event's number, as the weather service writes it, a warning is known whoever tells of it (alerting/told.ts).
      const alerts = features.flatMap((f) => {
        const { product_id, phenomena, significance, eventid } = f.properties;
        const office = product_id?.split("-")[1];
        return parseIemWarnings([f]).map((a) => (office && eventid ? { ...a, vtec: `/O.CON.${office}.${phenomena}.${significance}.${String(eventid).padStart(4, "0")}.000000T0000Z-000000T0000Z/` } : a));
      });
      return { alerts, made };
    },
    { staleMs: 60_000, patienceMs: 5_000 },
  );

/** "KOUN.TO.W.0045", with the year it began in. */
function numberOf(a: WeatherAlert): string | null {
  const number = /^\/O\.[A-Z]{3}\.([A-Z]{4}\.[A-Z]{2}\.[A-Z]\.\d{4})\./.exec(a.vtec ?? "")?.[1];
  return number ? `${new Date(a.issued ?? a.sent).getUTCFullYear()}.${number}` : null;
}

/**
 * The list to give out: the archive's, with the weather service's last words (`last`) on each warning where nothing newer
 * was sent, and with what the archive doesn't have. `listChanged` stays that of the last list, so the weather service's
 * next answer counts as newer.
 */
export async function fromArchive(last: AlertsResponse | undefined): Promise<AlertsResponse> {
  const archive = await archived();
  // The same object for everybody: it's compressed once (server/respond.ts).
  if (given?.archive !== archive || given.last !== last) given = { archive, last, list: joined(archive, last) };
  return given.list;
}
let given: { archive: Archived; last: AlertsResponse | undefined; list: AlertsResponse } | undefined;

function joined({ alerts, made }: Archived, last: AlertsResponse | undefined): AlertsResponse {
  const now = trueNow();
  const before = (last?.alerts ?? []).filter((a) => !isPast(Date.parse(a.ends ?? a.expires), now));
  const known = new Map(before.flatMap((a) => (numberOf(a) ? [[numberOf(a)!, a] as const] : [])));
  const told = alerts
    .filter((a) => !isPast(Date.parse(a.expires), now))
    .map((a) => {
      const was = known.get(numberOf(a) ?? "");
      if (!was) return a;
      // Its times are in whole minutes.
      return Date.parse(a.sent) - Date.parse(was.sent) < 60_000 ? was : { ...a, references: [was.id, ...(was.references ?? [])], issued: was.issued ?? was.sent };
    });
  const listed = new Set(alerts.map(numberOf));
  // One with a number that isn't in the archive any more is over, unless it had only just come.
  const others = before.filter((a) => {
    const number = numberOf(a);
    return number ? !listed.has(number) && made - Date.parse(a.sent) < NEW_MS : inNationalList(a);
  });
  return {
    alerts: [...told, ...others].sort((a, b) => b.rank - a.rank),
    updated: new Date(made).toISOString(),
    ...(last?.listChanged && { listChanged: last.listChanged }),
    from: "iem",
  };
}
