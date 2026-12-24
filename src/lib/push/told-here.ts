/**
 * The page's check and the service worker tell about the same warnings on the same device. While our server may wake
 * this browser, both go by one list of what was told, one at a time.
 */
import { TOLD_KEYS } from "../alerting/engine";
import type { Told } from "../alerting/told";
import { inTurn, pushStore, type Store } from "./store";

interface Kv {
  kvGet(key: string): string | null;
  kvSet(key: string, value: string): void;
}

const read = (kv: Kv, key: string): Record<string, number> => {
  try {
    return (JSON.parse(kv.kvGet(key) ?? "{}") as Record<string, number> | null) ?? {};
  } catch {
    return {};
  }
};
const higher = (a: Record<string, number>, b: Record<string, number>) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = Math.max(out[k] ?? -Infinity, v);
  return out;
};

/** What the page has told, and what the service worker has: known to both from here on. */
export async function shareTold(kv: Kv, store: Store = pushStore): Promise<void> {
  const theirs: Told = (await store.get("told")) ?? { ends: {}, levels: {} };
  const told: Told = { ends: higher(theirs.ends, read(kv, TOLD_KEYS[0])), levels: higher(theirs.levels, read(kv, TOLD_KEYS[1])) };
  kv.kvSet(TOLD_KEYS[0], JSON.stringify(told.ends));
  kv.kvSet(TOLD_KEYS[1], JSON.stringify(told.levels));
  await store.set("told", told);
}

/** For EngineIO's `turn`. */
export async function toldHere<T>(kv: Kv, tell: () => Promise<T>, store: Store = pushStore): Promise<T> {
  const on = await store.get("state").then((s) => !!s?.on, () => false);
  if (!on) return tell();
  return inTurn(async () => {
    await shareTold(kv, store).catch(() => {});
    try {
      return await tell();
    } finally {
      const told = { ends: read(kv, TOLD_KEYS[0]), levels: read(kv, TOLD_KEYS[1]) };
      await store.set("told", told).catch(() => {});
    }
  });
}
