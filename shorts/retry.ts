/**
 * Once an hour (.github/workflows/youtube-retry.yml): makes again the videos
 * that weren't posted because no voice could read them (voice.ts), until they
 * are up or their news is old. A run that ends that way leaves a marker in
 * the Actions cache (shorts-retry-<kind>-<run>); this finds the markers and
 * starts the kind again the way its schedule does, so everything else about a
 * scheduled run holds: quiet days are skipped, nothing is posted twice.
 */
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The Eastern date and hour at `ms`. */
function eastern(ms: number) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(ms).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

/** Whether a `kind` that failed at `then` is still worth posting at `now`: an old forecast never goes up as new. */
export function stillNews(kind: string, then: number, now: number): boolean {
  const [a, b] = [eastern(then), eastern(now)];
  switch (kind) {
    // "Today's risk" is worth nothing in the evening.
    case "outlook":
      return a.date === b.date && b.hour < 17;
    // The storm day it covers ends at 12Z (kinds/recap.ts).
    case "recap":
      return Math.floor((then - DAY / 2) / DAY) === Math.floor((now - DAY / 2) / DAY);
    // This week's lesson, and a three-month outlook while it still counts as new (kinds/seasonal.ts).
    case "lesson":
      return now - then < 6 * DAY;
    case "seasonal":
      return now - then < 3 * DAY;
    default:
      return a.date === b.date;
  }
}

export interface Cache {
  id: number;
  key: string;
  created_at: string;
}

/** Which kinds to start again, and which markers are done with. */
export function plan(caches: Cache[], now: number): { retry: string[]; drop: number[] } {
  const newest = new Map<string, Cache>();
  const drop: number[] = [];
  const at = (c: Cache) => Date.parse(c.created_at);
  for (const c of caches) {
    const kind = /^shorts-retry-([a-z]+)-/.exec(c.key)?.[1];
    if (!kind) continue;
    const other = newest.get(kind);
    if (other) drop.push(at(other) < at(c) ? other.id : c.id);
    if (!other || at(other) < at(c)) newest.set(kind, c);
  }
  const retry: string[] = [];
  for (const [kind, marker] of newest) {
    const posted = caches.some((c) => c.key.startsWith(`shorts-posted-et-${kind}-`) && at(c) > at(marker));
    if (posted || !stillNews(kind, at(marker), now)) drop.push(marker.id);
    else retry.push(kind);
  }
  return { retry, drop };
}

async function main() {
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo, GITHUB_REF_NAME: ref = "main" } = process.env;
  const api = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(`https://api.github.com/repos/${repo}/actions/${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res.status === 204 ? null : ((await res.json().catch(() => null)) as { actions_caches?: Cache[] } | null);
  };
  const list = async (key: string) => (await api("GET", `caches?per_page=100&sort=created_at&direction=desc&key=${key}`))?.actions_caches ?? [];
  const markers = await list("shorts-retry-");
  if (!markers.length) return console.log("Every video has its voice; nothing to make again.");
  const { retry, drop } = plan([...markers, ...(await list("shorts-posted-et-"))], Date.now());
  for (const kind of retry) {
    await api("POST", "workflows/youtube-shorts.yml/dispatches", { ref, inputs: { kind, scheduled: "true" } });
    console.log(`Started ${kind} again: it had no voice.`);
  }
  for (const id of drop) await api("DELETE", `caches/${id}`);
  if (drop.length) console.log(`${drop.length} done with (posted since, or old news).`);
}

if (process.argv[1]?.endsWith("retry.mjs")) {
  main().catch((err) => {
    console.error(`::error::${err instanceof Error ? err.message : err}`);
    process.exit(1);
  });
}
