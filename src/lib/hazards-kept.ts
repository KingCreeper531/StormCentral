/** What the hazard map keeps of a source that can't be had: loaded with the first answer that lacks one (`hazardsOf` in hooks/queries.ts). */
import { hasEnded } from "./alerts";
import type { WeatherAlert } from "./api/types";
import type { HazardsResponse } from "./feeds/hazards";
import { ownTime, trueTime } from "./feeds/true-time";

/** How long a failed source's last polygons stay on the map. */
const KEEP_MS = 15 * 60_000;
/** One without an end that can be read (it's empty then) stays this long at most, and Germany's. */
const KEEP_GRAVE_MS = 60 * 60_000;
/**
 * Whether one from a list this old still stands while its service can't be reached. Longer than the rest: Canada's and
 * Germany's to take cover for, a tornado or the worst color they have. Not the US's: the country's own list says when
 * those are over, and has rules of its own for when it can't be had.
 */
const staysKept = (a: WeatherAlert, age: number) => {
  const canada = a.source === "eccc";
  const grave = (canada || a.source === "dwd") && a.category === "warning" && (a.severity === "Extreme" || a.event === "Tornado Warning");
  return age < (!grave ? KEEP_MS : canada && (a.ends || a.expires) ? Infinity : KEEP_GRAVE_MS);
};

/**
 * An answer with a source missing would wipe that source's watches and
 * advisories off the map: keep the ones from the last answer (`before`, loaded
 * at `loadedAt`) that haven't ended, for a while, and those to take cover for longer (`staysKept`): with no word from there,
 * that such a warning is gone is the worse mistake. `kept` says how old they are. When the answer says which
 * US alerts it lacks (`missing`), exactly those are kept, for as long as they're out.
 * When a list of the server's is old itself (`read`), it counts as kept since then.
 */
export function keepFailedSources(next: HazardsResponse, before: HazardsResponse | undefined, loadedAt: number, now = Date.now()): HazardsResponse {
  const { read } = next;
  if (read) next = { ...next, kept: Object.fromEntries(Object.entries(read).map(([source, at]) => [source, ownTime(at)])) };
  if (!next.failed.length || !before) return next;
  const on = (a: WeatherAlert) => !hasEnded(a, trueTime(now));
  const lacking = next.missing && new Set(next.missing);
  const held = lacking ? before.alerts.filter((a) => on(a) && lacking.delete(a.id)) : [];
  // It isn't known what's out, and the last answer lacked some shapes itself: what it lacked is still missing.
  const missing = lacking ? [...lacking] : next.failed.includes("nws") ? before.missing : undefined;
  const kept: NonNullable<HazardsResponse["kept"]> = { ...next.kept };
  for (const source of next.failed) {
    if (source === "nws" && lacking) continue;
    const at = before.kept?.[source] ?? (before.failed.includes(source) && !(source === "nws" && missing) ? undefined : loadedAt);
    if (at != null && (now - at < KEEP_MS || before.alerts.some((a) => a.source === source && staysKept(a, now - at) && on(a)))) kept[source] = at;
  }
  if (!Object.keys(kept).length && !lacking) return next;
  const have = new Set(next.alerts.map((a) => a.id));
  const old = before.alerts.filter((a) => a.source && a.source in kept && !have.has(a.id) && on(a) && staysKept(a, now - kept[a.source]!));
  return {
    ...next,
    alerts: [...next.alerts, ...held, ...old].sort((a, b) => b.rank - a.rank),
    failed: lacking && !lacking.size ? next.failed.filter((s) => s !== "nws") : next.failed,
    kept,
    // What it may have lacked it still lacks.
    unsure: before.unsure,
    ...(missing && { missing }),
  };
}
