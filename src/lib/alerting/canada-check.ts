/** Asking Environment Canada for the places it warns for, and when that last worked: for the checks in the page and what Settings says of them. */
import { getJson, HttpError } from "../api/http";
import type { AlertsResponse } from "../api/types";
import { warnedByCanada } from "../canada";
import { type CanadaLang } from "../canada-details";
import type { LatLon } from "../geo";
import { in48 } from "../us-outline";

const KEY = "stormcentral:alerts:canada";
/** `asOf`: Canada's newest list we have had, null until there was one. `tried`: when it was last asked for. Epoch ms, true time. */
export interface CanadaCheck {
  asOf: number | null;
  tried: number;
}

export function lastCanadaCheck(): CanadaCheck | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? "null") as CanadaCheck | null;
    return c && Number.isFinite(c.tried) ? c : null;
  } catch {
    return null;
  }
}
function note(tried: number, asOf: number | null) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ tried, asOf: asOf ?? lastCanadaCheck()?.asOf ?? null }));
  } catch {
    /* storage full or blocked: Settings can't say when, that's all */
  }
}

/** A list older than this when it was last asked for: Canada isn't answering. (Our server keeps one for eight minutes at most.) */
const LATE_MS = 12 * 60_000;
export const canadaLate = ({ asOf, tried }: CanadaCheck): boolean => asOf == null || tried - asOf > LATE_MS;

/** Whether a place looks like one of Canada's, to offer its settings; not while only the outline can tell and it isn't here yet. Alaska's southeast lies within the same lines. */
export const looksCanadian = (p: LatLon): boolean => warnedByCanada(p, null) && in48(p.lat, p.lon) === false && !(p.lat < 60 && p.lon < -130);

const refused = (err: unknown) => err instanceof HttpError && err.status === 400;
/** Where the National Weather Service said it doesn't warn. It isn't asked there again until the page is loaded anew. */
const notUs = new Set<string>();

/**
 * A place's list from whoever warns there. The National Weather Service first: the lines between the two countries are
 * its to know. Should it fail, Canada's counts if it has something out there; with nothing, the failure stands, for
 * an empty list would say that all is well.
 */
export async function placeAlerts(point: string, at: LatLon, lang: CanadaLang, now: () => number): Promise<AlertsResponse> {
  let failed: unknown;
  if (!notUs.has(point)) {
    try {
      return await getJson<AlertsResponse>(`/api/alerts?${point}`);
    } catch (err) {
      if (!warnedByCanada(at, null)) throw err;
      if (refused(err)) notUs.add(point);
      else failed = err;
    }
  }
  let canada: AlertsResponse;
  try {
    canada = await getJson<AlertsResponse>(`/api/canada-alerts?${point}&lang=${lang}`);
  } catch (err) {
    // In the U.S. after all: the National Weather Service was wrong about it, and is asked again the next time.
    if (err instanceof HttpError && err.status === 409) notUs.delete(point);
    else if (!failed && !refused(err)) note(now(), null);
    throw failed ?? err;
  }
  if (failed && !canada.alerts.length) throw failed;
  if (!failed) note(now(), Date.parse(canada.updated));
  return canada;
}
