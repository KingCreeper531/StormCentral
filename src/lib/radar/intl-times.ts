/** Which scans the other countries' radars have: for the feed. */
import { type IntlRadar } from "./intl";

export const fromJmaStamp = (s: string) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:00Z`;
export const JMA_TIMES_URL = "https://www.jma.go.jp/bosai/jmatile/data/nowc/targetTimes_N1.json";
/** Times on a source's fixed grid: `count` steps ending at the newest that should be published by `now`. */
export function gridTimes(r: Pick<IntlRadar, "stepMin" | "latencyMin">, now: number, minutes: number): string[] {
  const step = r.stepMin * 60_000;
  const newest = Math.floor((now - r.latencyMin * 60_000) / step) * step;
  const out: string[] = [];
  for (let t = newest - Math.floor((minutes * 60_000) / step) * step; t <= newest; t += step) out.push(new Date(t).toISOString().replace(".000Z", "Z"));
  return out;
}
/** Observed frames from JMA's time list (base time = valid time), oldest first. */
export function parseJmaTimes(list: readonly { basetime?: string; validtime?: string }[]): string[] {
  const out = new Set<string>();
  for (const t of list) if (t.basetime && t.basetime === t.validtime && /^\d{14}$/.test(t.basetime)) out.add(fromJmaStamp(t.basetime));
  return [...out].sort();
}
