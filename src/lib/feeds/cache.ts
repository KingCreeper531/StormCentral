/**
 * Feed cache with request coalescing. On the server it is process-wide:
 * during a severe-weather outbreak thousands of clients poll the same alert
 * feed, and coalescing collapses concurrent misses into ONE upstream request.
 * If the upstream briefly fails, the old entry is served instead
 * (stale-if-error), but only for `staleMs` past its time: after that the
 * failure is passed on, so nobody is shown old data as if it were current. On
 * a phone it is per app session, and `persist` entries also survive restarts.
 */
interface Entry<T> {
  value: T;
  expires: number;
  /** After a failed refresh: serve the old value until then instead of trying the upstream again. */
  retryAt?: number;
  /** Its source kept people waiting for all of `patienceMs`: until it answers again, they aren't kept as long. */
  hangs?: true;
}

export interface CacheOptions {
  /** Browser only: also keep the entry in localStorage, so it survives restarts. */
  persist?: boolean;
  /**
   * How long past its lifetime an entry may stand in for a failed refresh.
   * By default four more lifetimes, at least 15 minutes. 0 never does.
   */
  staleMs?: number;
  /**
   * Server only: for this long past its lifetime an entry is still answered at
   * once, and the next one loads behind it, so nobody waits for a slow source.
   * Never longer than `staleMs`. Not for warnings or anything else a person
   * acts on within minutes. (A browser or phone shows its last answer itself
   * while it asks for the next, so there it would only make the data older.)
   */
  behindMs?: number;
  /**
   * Server only: how long to wait for a slow source before the entry stands in as it does for one that failed
   * (never past `staleMs`). 12 seconds, or with `behindMs`, which says how old is too old, for as long as it takes.
   */
  patienceMs?: number;
  /**
   * Our own server only (`keepWarm`): the next one is asked for this long before the lifetime ends, by itself, for as
   * long as somebody still comes for it. So nobody waits for the source, and what is given out gets less old, not older.
   */
  aheadMs?: number;
}

const STALE_MIN_MS = 15 * 60_000;
/** After a failed refresh, requests get the old entry for this long before the upstream is tried again. */
const RETRY_MS = 15_000;

/**
 * `patienceMs` by default: a source that hangs is no better than one that fails. Not much less, though: a source that
 * takes 5 seconds has new warnings, and giving out the last ones instead made each reach people a minute later.
 */
const PATIENCE_MS = 12_000;
const HANGS_MS = 500;

const onServer = () => typeof window === "undefined";

/** What everybody shares stays warm for this long after somebody last asked: through a quiet night too. */
const WANTED_MS = 12 * 3_600_000;
let warm = false;
/**
 * Entries with `aheadMs` are refreshed by themselves from now on. Only for the hosted server (instrumentation.ts): the
 * one inside the desktop app would go on loading over somebody's own connection while nobody looks.
 */
export const keepWarm = (on = true) => void (warm = on);
/** Whether the shared copies are kept ready here, and for how long after the last visitor. */
export const warmFor = () => (warm ? WANTED_MS : 0);
const ahead = new Map<string, { wantedAt: number; timer?: ReturnType<typeof setTimeout> }>();

/**
 * Each kind of entry (the key up to its first ":") has a store of its own, and in it what everybody shares (a key
 * without a number: "alerts:national") is apart from what one place or one question asked for. So a rush of places,
 * or somebody making up addresses, can't push out the copy of the warnings that stands in when the source fails.
 */
/** Warnings are asked for by the exact spot: a town has thousands, and with room for few each would be asked for again. */
const ROOM: Readonly<Record<string, number>> = { "alerts#": 2_000 };
/** The last `most` that somebody asked for. Not lib/lru, which counts bytes and ages too: this one is in every page's first code, on Daily twice. */
class Recent {
  private readonly map = new Map<string, Entry<unknown>>();
  constructor(private readonly most: number) {}
  has(key: string) {
    return this.map.has(key);
  }
  get(key: string) {
    const entry = this.map.get(key);
    if (entry) this.set(key, entry);
    return entry;
  }
  /** What was asked for longest ago stands first, and goes when there are too many. */
  set(key: string, entry: Entry<unknown>) {
    this.map.delete(key);
    this.map.set(key, entry);
    if (this.map.size > this.most) this.map.delete(this.map.keys().next().value!);
  }
}
const stores = new Map<string, Recent>();
function storeOf(key: string): Recent {
  const forOne = /\d/.test(key);
  const name = `${key.split(":", 1)[0]}${forOne ? "#" : ""}`;
  let store = stores.get(name);
  if (!store) stores.set(name, (store = new Recent(ROOM[name] ?? (forOne ? 250 : 500))));
  return store;
}
const inflight = new Map<string, { answer: Promise<unknown>; since: number }>();
const PERSIST_PREFIX = "stormcentral:feed:";

function readPersisted<T>(key: string): Entry<T> | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(PERSIST_PREFIX + key);
    return raw ? (JSON.parse(raw) as Entry<T>) : undefined;
  } catch {
    return undefined;
  }
}

function writePersisted(key: string, entry: Entry<unknown>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PERSIST_PREFIX + key, JSON.stringify(entry));
  } catch {
    /* quota or privacy mode: the in-memory entry still works */
  }
}

/** Whether `cached` just gave an older copy for this key and the next one is on its way: worth asking again in a moment. */
export function refreshing(key: string): boolean {
  return inflight.has(key) && storeOf(key).has(key);
}

/** Asks the source, for everyone who wants this entry until the answer is there. `hit`: what stands in if that fails, until `staleUntil`. */
function ask<T>(key: string, ttlMs: number, load: () => Promise<T>, opts: CacheOptions, hit: Entry<T> | undefined, staleUntil: number) {
  const answer = load()
    .then((value) => {
      const entry: Entry<T> = { value, expires: Date.now() + ttlMs };
      storeOf(key).set(key, entry);
      if (opts.persist) writePersisted(key, entry);
      return value;
    })
    .catch((err) => {
      // stale-if-error
      if (!hit || staleUntil <= Date.now()) throw err;
      hit.retryAt = Date.now() + RETRY_MS;
      return hit.value;
    })
    .finally(() => {
      inflight.delete(key);
      askAhead(key, ttlMs, load, opts);
    });
  const asked = { answer, since: Date.now() };
  inflight.set(key, asked);
  answer.catch(() => {}); // maybe nobody is waiting for it anymore; the next request finds out
  return asked;
}

/** The next refresh of an entry kept warm: `aheadMs` before its end, or soon again after one that failed. */
function askAhead<T>(key: string, ttlMs: number, load: () => Promise<T>, opts: CacheOptions) {
  const kept = ahead.get(key);
  if (!kept || !warm) return;
  clearTimeout(kept.timer);
  if (Date.now() - kept.wantedAt > WANTED_MS) return void ahead.delete(key);
  const hit = storeOf(key).get(key) as Entry<T> | undefined;
  // No longer than a lifetime, though the clock may have been set back since.
  const wait = Math.max(hit ? Math.min(ttlMs, hit.expires - Date.now()) - opts.aheadMs! : 0, hit && !hit.retryAt ? 0 : RETRY_MS);
  kept.timer = setTimeout(() => {
    if (inflight.has(key)) return;
    const now = storeOf(key).get(key) as Entry<T> | undefined;
    ask(key, ttlMs, load, opts, now, now ? now.expires + (opts.staleMs ?? Math.max(STALE_MIN_MS, ttlMs * 4)) : 0);
  }, wait);
  (kept.timer as { unref?: () => void }).unref?.(); // never what keeps the process alive
}

export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>, opts: CacheOptions = {}): Promise<T> {
  const store = storeOf(key);
  let hit = store.get(key) as Entry<T> | undefined;
  if (!hit && opts.persist) {
    hit = readPersisted<T>(key);
    if (hit) store.set(key, hit);
  }
  const now = Date.now();
  // One that would last longer than ever is from before the clock was set back: asked for anew, or it would stay for hours.
  if (hit && hit.expires - now > ttlMs) hit.expires = now;
  if (opts.aheadMs && warm) {
    const kept = ahead.get(key);
    if (kept) kept.wantedAt = now;
    else ahead.set(key, { wantedAt: now });
  }
  if (hit && hit.expires > now) return hit.value;
  const staleUntil = hit ? hit.expires + (opts.staleMs ?? Math.max(STALE_MIN_MS, ttlMs * 4)) : 0;
  if (hit?.retryAt && hit.retryAt > now && hit.retryAt - now <= RETRY_MS && staleUntil > now) return hit.value;

  const behind = hit && onServer() && now < Math.min(staleUntil, hit.expires + (opts.behindMs ?? 0));
  /** `answer`, or the older copy once this one has kept people waiting long enough. */
  const orOlder = async ({ answer, since }: { answer: Promise<T>; since: number }): Promise<T> => {
    const patience = opts.patienceMs ?? (opts.behindMs ? Infinity : PATIENCE_MS);
    if (!hit || !onServer() || staleUntil <= now || patience === Infinity) return answer;
    const wait = since + (hit.hangs ? Math.min(HANGS_MS, patience) : patience) - now;
    if (wait <= 0) return hit.value;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const waited = new Promise<"waited">((r) => (timer = setTimeout(() => r("waited"), wait)));
    const first = await Promise.race([answer.then((value) => ({ value })), waited]).finally(() => clearTimeout(timer));
    if (first !== "waited") return first.value;
    hit.hangs = true;
    return staleUntil > Date.now() ? hit.value : answer;
  };

  const pending = inflight.get(key) as { answer: Promise<T>; since: number } | undefined;
  if (pending) return behind ? hit!.value : orOlder(pending);

  const asked = ask(key, ttlMs, load, opts, hit, staleUntil);
  return behind ? hit!.value : orOlder(asked);
}
