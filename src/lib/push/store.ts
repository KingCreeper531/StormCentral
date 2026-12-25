/**
 * What the page and the service worker both need, in the one storage both can reach (IndexedDB). It never leaves the
 * device, but for what `registration.ts` sends.
 */
import type { Spots, Told } from "../alerting/told";
import type { WatchConfig } from "../alerting/types";
import type { WeatherAlert } from "../api/types";

/** The places warnings are checked for, and how they are to be told about. */
export type PushConfig = Pick<WatchConfig, "settings" | "places" | "units" | "clock" | "lang">;

export interface PushState {
  /** Switched on here. */
  on: boolean;
  /** What our server knows this browser by: made up here, and only its hash is kept there. */
  token: string;
  /** What was last registered, as text, and when our server last confirmed one. */
  registered?: string;
  registeredAt?: number;
  /** A message came last. */
  heardAt?: number;
  /** The last test: when it was sent (or will be), and how long it took. */
  test?: { at: number; took?: number };
  /** Why the last try failed. */
  problem?: "server" | "full" | "off" | "browser" | "lost";
  /** Switched off, but our server hasn't confirmed yet that it has forgotten this browser. */
  leaving?: boolean;
}

/** The last message about a warning at a place, by event and place ("2026.KTAE.FF.W.0062@home"): to say it again, and beside others. */
export type Heard = Record<string, { alert: WeatherAlert; ends: number }>;

export interface Kept {
  config: PushConfig;
  state: PushState;
  told: Told;
  /** Where each place was when it was told (told.ts): the notification goes by that. */
  spots: Spots;
  heard: Heard;
  /** The counties and zones of each place, by where it is (`zoneKey`). */
  zones: Record<string, string[]>;
  /** Where the National Weather Service said it has none: the first time without another answer since, and the last. */
  noZones: Record<string, { first: number; last: number }>;
  /** When they were asked for: they're redrawn now and then. */
  zonesAt: number;
  /** The place of a warning that was tapped, for the page to open with. */
  open: { name: string; lat: number; lon: number; country?: string; example?: true; at: number };
}

export interface Store {
  get<K extends keyof Kept>(key: K): Promise<Kept[K] | undefined>;
  set<K extends keyof Kept>(key: K, value: Kept[K] | undefined): Promise<void>;
}

const [NAME, TABLE] = ["stormcentral-push", "kept"];
let db: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  return (db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const asked = indexedDB.open(NAME, 1);
    asked.onupgradeneeded = () => asked.result.createObjectStore(TABLE);
    asked.onerror = () => reject(asked.error ?? new Error("no storage"));
    asked.onsuccess = () => {
      // Closed by the browser (site data removed): opened anew the next time.
      asked.result.onclose = () => (db = null);
      asked.result.onversionchange = () => {
        asked.result.close();
        db = null;
      };
      resolve(asked.result);
    };
  }).catch((err) => {
    db = null;
    throw err;
  }));
}

/** Longer than any storage that works takes. One that never answers (Safari has had that) mustn't hold up a warning. */
export const LIMIT_MS = 2000;
/** After that it isn't asked for so long: one warning asks several times, and is to wait once at most. */
const REST_MS = 10_000;
let restUntil = 0;

async function once<T>(mode: IDBTransactionMode, ask: (table: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  // By a clock that nobody sets.
  if (performance.now() < restUntil) throw new Error("The storage didn't answer a moment ago");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      // Then it's tried from the start.
      db = null;
      restUntil = performance.now() + REST_MS;
      reject(new Error("The storage doesn't answer"));
    }, LIMIT_MS);
  });
  try {
    return await Promise.race([asked(mode, ask), limit]);
  } finally {
    clearTimeout(timer);
  }
}

async function asked<T>(mode: IDBTransactionMode, ask: (table: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const table = (await open()).transaction(TABLE, mode).objectStore(TABLE);
  return new Promise((resolve, reject) => {
    const request = ask(table);
    const { transaction } = table;
    if (mode === "readonly") request.onsuccess = () => resolve(request.result);
    else transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = transaction.onerror = () => reject(transaction.error ?? request.error ?? new Error("no storage"));
  });
}

export const pushStore: Store = {
  get: (key) => once("readonly", (t) => t.get(key)),
  set: async (key, value) => void (await once("readwrite", (t) => (value === undefined ? t.delete(key) : t.put(value, key)) as IDBRequest<unknown>)),
};

/** In the page's own storage: warnings while the app is closed were switched on here (web-push.ts notes it). */
export const ON_KEY = "stormcentral:push";

/** For the page: whether that was switched on here, without asking the storage. */
export function wasSwitchedOn(): boolean {
  try {
    return localStorage.getItem(ON_KEY) === "1";
  } catch {
    return false;
  }
}

/** For the page: whether our server may wake this browser. Where that was never switched on, the storage isn't even asked. */
export async function isOn(store: Store = pushStore): Promise<boolean> {
  if (!wasSwitchedOn()) return false;
  try {
    return !!(await store.get("state"))?.on;
  } catch {
    return false;
  }
}

const LOCK = "stormcentral:telling";
/** The other one is only ever busy for a moment. */
const WAIT_MS = 3000;

/** One at a time, on this whole device: the page and the service worker. Not held up by one that got stuck. */
export async function inTurn<T>(work: () => Promise<T>, waitMs = WAIT_MS): Promise<T> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (!locks) return work();
  const waiting = new AbortController();
  const timer = setTimeout(() => waiting.abort(), waitMs);
  let mine = false;
  try {
    return (await locks.request(LOCK, { signal: waiting.signal }, () => {
      clearTimeout(timer);
      mine = true;
      return work();
    })) as T;
  } catch (err) {
    if (mine) throw err;
    return work();
  } finally {
    clearTimeout(timer);
  }
}
