/**
 * Once an hour (.github/workflows/youtube-retry.yml): makes again the videos
 * that weren't posted because their data couldn't be loaded, no voice could read
 * them (voice.ts) or YouTube didn't take them, until they are up or their news is old. A run that ends
 * that way leaves a marker in the Actions cache
 * (shorts-retry-<kind>-<its day>-<run>); this finds the markers and starts the
 * kind again the way its schedule does, so everything else about a scheduled
 * run holds: quiet days are skipped, nothing is posted twice.
 */
import { eastern, shortDay } from "./post";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** From here to where the new run picks its day: GitHub finding a computer, and installing the renderer. */
const START = HOUR / 4;

/** Whether the video of `kind` for `day` (post.ts) is still worth posting at `now`: an old forecast never goes up as new. */
export function stillNews(kind: string, day: string, now: number): boolean {
  const { date, hour } = eastern(now);
  switch (kind) {
    // "Today's risk" is worth nothing in the evening, and the week ahead starts a day later then (kinds/weekly.ts).
    case "outlook":
    case "weekly":
      return day === date && hour < 17;
    // Until the storm day it covers is over, or the month.
    case "recap":
    case "seasonal":
      return day === shortDay(kind, now);
    // This week's lesson.
    case "lesson":
      return Date.parse(date) - Date.parse(day) < 6 * DAY;
    default:
      return day === date;
  }
}

export interface Cache {
  id: number;
  key: string;
  created_at: string;
}

/** Which kinds to start again, which never went up while they were news, and which markers are done with. */
export function plan(caches: Cache[], now: number): { retry: string[]; lost: string[]; drop: number[] } {
  const newest = new Map<string, Cache & { day: string }>();
  const drop: number[] = [];
  const at = (c: Cache) => Date.parse(c.created_at);
  for (const c of caches) {
    if (!c.key.startsWith("shorts-retry-")) continue;
    const [, kind, day] = /^shorts-retry-([a-z]+)-(\d{4}-\d\d(?:-\d\d)?)-\d+$/.exec(c.key) ?? [];
    if (!kind || !day) {
      drop.push(c.id);
      continue;
    }
    const other = newest.get(kind);
    if (other) drop.push(at(other) < at(c) ? other.id : c.id);
    if (!other || at(other) < at(c)) newest.set(kind, { ...c, day });
  }
  const retry: string[] = [];
  const lost: string[] = [];
  for (const [kind, marker] of newest) {
    const posted = caches.some((c) => c.key.startsWith(`shorts-posted-et-${kind}-`) && at(c) > at(marker));
    // A seasonal outlook counts as new for three days (kinds/seasonal.ts).
    const old = kind === "seasonal" && now - at(marker) > 3 * DAY;
    if (!posted && !old && stillNews(kind, marker.day, now + START)) {
      retry.push(kind);
      continue;
    }
    drop.push(marker.id);
    if (!posted) lost.push(`${kind} of ${marker.day}`);
  }
  return { retry, lost, drop };
}

/** One look: starts what's waiting and clears what's done; returns the videos that never went up. */
export async function look(env: Record<string, string | undefined>, ask: typeof fetch = fetch): Promise<string[]> {
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo, GITHUB_REF_NAME: ref = "main" } = env;
  const api = async (method: string, path: string, body?: unknown) => {
    const res = await ask(`https://api.github.com/repos/${repo}/actions/${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    // A marker that's already gone is as good as deleted.
    if (!res.ok && !(method === "DELETE" && res.status === 404)) throw new Error(`${method} ${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res.status === 204 ? null : ((await res.json().catch(() => null)) as { actions_caches?: Cache[] } | null);
  };
  const list = async (key: string) => (await api("GET", `caches?per_page=100&sort=created_at&direction=desc&key=${key}`))?.actions_caches ?? [];
  // When GitHub doesn't answer, the next hour does it again: no reason for a failed run, nor to leave out the rest.
  const passing = (what: string) => (err: unknown) => console.warn(`::warning::${what}; the next hour tries again: ${err instanceof Error ? err.message : err}`);
  try {
    const markers = await list("shorts-retry-");
    if (!markers.length) {
      console.log("Every video is up; nothing to make again.");
      return [];
    }
    const { retry, lost, drop } = plan([...markers, ...(await list("shorts-posted-et-"))], Date.now());
    for (const kind of retry) {
      await api("POST", "workflows/youtube-shorts.yml/dispatches", { ref, inputs: { kind, scheduled: "true" } }).then(
        () => console.log(`Started ${kind} again: it isn't up yet.`),
        passing(`Couldn't start ${kind}`),
      );
    }
    for (const id of drop) await api("DELETE", `caches/${id}`).catch(passing("Couldn't clear a marker"));
    return lost;
  } catch (err) {
    passing("Couldn't look for videos to make again")(err);
    return [];
  }
}

async function main() {
  const lost = await look(process.env);
  // The runs that didn't get there ended well, as another try was coming: this is where a video that never went up shows.
  if (lost.length) throw new Error(`Not posted in time: ${lost.join(", ")} (its runs of YouTube Shorts say why)`);
}

if (process.argv[1]?.endsWith("retry.mjs")) {
  main().catch((err) => {
    console.error(`::error::${err instanceof Error ? err.message : err}`);
    process.exit(1);
  });
}
