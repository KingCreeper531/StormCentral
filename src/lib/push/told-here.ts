/**
 * The page's check and the service worker tell about the same warnings on the same device. While our server may wake
 * this browser, both go by one list of what was told, one at a time.
 */
import { TOLD_KEYS } from "../alerting/engine";
import type { Missing, Rang, Spots, Told } from "../alerting/told";
import { inTurn, isOn, LIMIT_MS, pushStore, type Store } from "./store";

interface Kv {
  now(): number;
  kvGet(key: string): string | null;
  kvSet(key: string, value: string): void;
}

const read = <T = number>(kv: Kv, key: string): Record<string, T> => {
  try {
    return (JSON.parse(kv.kvGet(key) ?? "{}") as Record<string, T> | null) ?? {};
  } catch {
    return {};
  }
};
const higher = (a: Record<string, number>, b: Record<string, number>) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = Math.max(out[k] ?? -Infinity, v);
  return out;
};
/** Of two notes of a flood's sound the later one: it was the worse. */
const later = (a: Record<string, Rang>, b: Record<string, Rang>) => ({ ...a, ...Object.fromEntries(Object.entries(b).filter(([k, [, at]]) => !((a[k]?.[1] ?? 0) > at))) });

/** What the page has told, and what the service worker has: known to both from here on. */
export async function shareTold(kv: Kv, store: Store = pushStore): Promise<void> {
  const theirs: Told = (await store.get("told")) ?? { ends: {}, levels: {} };
  const mine = read(kv, TOLD_KEYS[0]);
  const told: Told = { ends: higher(theirs.ends, mine), levels: higher(theirs.levels, read(kv, TOLD_KEYS[1])), rang: later(theirs.rang ?? {}, read<Rang>(kv, TOLD_KEYS[6])) };
  // The page's lists can be older than what our server has just sent: by those, it hasn't left the place.
  const news = Object.keys(told.ends).filter((k) => told.ends[k] !== mine[k]);
  if (news.length) kv.kvSet(TOLD_KEYS[3], JSON.stringify({ ...read(kv, TOLD_KEYS[3]), ...Object.fromEntries(news.map((k) => [k, -kv.now()])) } satisfies Missing));
  kv.kvSet(TOLD_KEYS[0], JSON.stringify(told.ends));
  kv.kvSet(TOLD_KEYS[1], JSON.stringify(told.levels));
  kv.kvSet(TOLD_KEYS[6], JSON.stringify(told.rang));
  await store.set("told", told);
  // Whoever told first named the notification.
  const spots: Spots = { ...read<string>(kv, TOLD_KEYS[2]), ...(await store.get("spots")) };
  kv.kvSet(TOLD_KEYS[2], JSON.stringify(spots));
  await store.set("spots", spots);
}

/** For EngineIO's `turn`. Whatever the storage and the service worker do, `tell` begins within LIMIT_MS: a warning told twice is better than one told late. */
export async function toldHere<T>(kv: Kv, tell: () => Promise<T>, store: Store = pushStore): Promise<T> {
  const until = performance.now() + LIMIT_MS;
  const left = () => Math.max(0, until - performance.now());
  if (!(await isOn(store))) return tell();
  return inTurn(async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([shareTold(kv, store).catch(() => {}), new Promise((r) => (timer = setTimeout(r, left())))]);
    clearTimeout(timer);
    try {
      return await tell();
    } finally {
      const told = { ends: read(kv, TOLD_KEYS[0]), levels: read(kv, TOLD_KEYS[1]), rang: read<Rang>(kv, TOLD_KEYS[6]) };
      await store.set("told", told).catch(() => {});
      await store.set("spots", read<string>(kv, TOLD_KEYS[2])).catch(() => {});
    }
  }, left());
}
