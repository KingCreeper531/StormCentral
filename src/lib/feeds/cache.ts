import { LruCache } from "../lru";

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
}

const STALE_MIN_MS = 15 * 60_000;
/** After a failed refresh, requests get the old entry for this long before the upstream is tried again. */
const RETRY_MS = 15_000;

const store = new LruCache<Entry<unknown>>({ maxEntries: 500 });
const inflight = new Map<string, Promise<unknown>>();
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
  return inflight.has(key) && store.has(key);
}

export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>, opts: CacheOptions = {}): Promise<T> {
  let hit = store.get(key) as Entry<T> | undefined;
  if (!hit && opts.persist) {
    hit = readPersisted<T>(key);
    if (hit) store.set(key, hit);
  }
  const now = Date.now();
  // One that would last longer than ever is from before the clock was set back: asked for anew, or it would stay for hours.
  if (hit && hit.expires - now > ttlMs) hit.expires = now;
  if (hit && hit.expires > now) return hit.value;
  const staleUntil = hit ? hit.expires + (opts.staleMs ?? Math.max(STALE_MIN_MS, ttlMs * 4)) : 0;
  if (hit?.retryAt && hit.retryAt > now && hit.retryAt - now <= RETRY_MS && staleUntil > now) return hit.value;

  const behind = hit && typeof window === "undefined" && now < Math.min(staleUntil, hit.expires + (opts.behindMs ?? 0));

  const pending = inflight.get(key) as Promise<T> | undefined;
  if (pending) return behind ? hit!.value : pending;

  const p = load()
    .then((value) => {
      const entry: Entry<T> = { value, expires: Date.now() + ttlMs };
      store.set(key, entry);
      if (opts.persist) writePersisted(key, entry);
      return value;
    })
    .catch((err) => {
      // stale-if-error
      if (!hit || staleUntil <= Date.now()) throw err;
      hit.retryAt = Date.now() + RETRY_MS;
      return hit.value;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  if (behind) {
    p.catch(() => {}); // nobody is waiting for this one; the next request finds out
    return hit!.value;
  }
  return p;
}
