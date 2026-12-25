import { connectAirLink, type AirLink, type AirLinkOptions, type SavedState } from "@/lib/broadcast/link";
import { mergeChanges, sameJson } from "@/lib/merge";
import type { TakingStore } from "@/store/shared-storage";
import { takeSettings } from "@/store/take-settings";

/** `persist` is missing where nothing can be saved. */
export interface SavedStore extends TakingStore {
  getState: () => unknown;
  subscribe: (heard: () => void) => () => void;
}

type Settings = Record<string, unknown>;

let taking = false;
/** What changes right now was changed in the other window, which does by itself what comes of that. */
export const takingSettings = () => taking;

/**
 * The saved settings of the controls and the picture's window. Each window has
 * a copy, and saves only what was changed in it (store/shared-storage.ts), so
 * what is stored can also be another tab's: another place, another map. The
 * two therefore hand each other their own copy instead of reading it there,
 * and take from the other's only what was changed: something else may just
 * have been changed here.
 */
export function savedStores<K extends string>(stores: Record<K, SavedStore>) {
  const keys = (Object.keys(stores) as K[]).filter((k) => stores[k].persist);
  /** As the other window knows them: from it, or told to it. */
  const known = new Map<string, Settings>();
  const copy = (key: K) => {
    const state = stores[key].getState() as never;
    return (stores[key].persist!.getOptions().partialize?.(state) ?? state) as Settings;
  };
  return {
    /** All of them, as they are in this window. */
    all: (): SavedState[] => keys.map((key) => ({ key, state: copy(key) })),
    /** Hears which were changed in this window. */
    listen(changed: (change: SavedState) => void): () => void {
      const tell = (key: K) => {
        const state = copy(key);
        const before = known.get(key)!;
        const fields = [...new Set([...Object.keys(before), ...Object.keys(state)])].filter((f) => !sameJson(before[f], state[f]));
        if (!fields.length) return;
        known.set(key, state);
        changed({ key, state, was: Object.fromEntries(fields.map((f) => [f, before[f]])) });
      };
      const offs = keys.map((k) => {
        known.set(k, copy(k));
        return stores[k].subscribe(() => queueMicrotask(() => tell(k)));
      });
      return () => offs.forEach((off) => off());
    },
    /** What the other window sent. */
    take({ key: name, state, was }: SavedState) {
      const key = keys.find((k) => k === name);
      if (!key) return;
      const store = stores[key];
      taking = true;
      try {
        // Without one from a window that still has an older version of the page open: what is stored, then.
        if (state === undefined) void store.persist!.rehydrate();
        else if (!was) takeSettings(store, state);
        else {
          const own = copy(key);
          const next = { ...own };
          for (const f of Object.keys(was)) next[f] = mergeChanges(was[f], (state as Settings)[f], own[f], "mine");
          if (!sameJson(next, own)) takeSettings(store, next);
        }
      } finally {
        taking = false;
      }
      // That needn't be said back.
      known.set(key, copy(key));
    },
  };
}

/**
 * Either end of the link with the settings kept in step, alike for both: what
 * is changed in one window goes to the other, and one that has just opened or
 * reloaded gets all of them as the other has them. `wait`: a slider sends many
 * changes, this many milliseconds of them are taken over at once.
 */
export function connectSettings(o: Omit<AirLinkOptions, "settings" | "onSaved">, saved: ReturnType<typeof savedStores>, wait = 0): AirLink {
  const waiting = new Map<string, { change: SavedState; timer: ReturnType<typeof setTimeout> }>();
  const take = (key: string) => {
    const it = waiting.get(key);
    if (!it) return;
    clearTimeout(it.timer);
    waiting.delete(key);
    saved.take(it.change);
  };
  const link = connectAirLink({
    ...o,
    settings: () => {
      [...waiting.keys()].forEach(take);
      return saved.all();
    },
    onSaved: (change) => {
      const { key, was } = change;
      // Without `wait` not even a timer: behind other windows it may take a minute. All of them come only once.
      if (!wait || !was) {
        take(key);
        return saved.take(change);
      }
      const before = waiting.get(key);
      waiting.set(key, { change: { ...change, was: { ...was, ...before?.change.was } }, timer: before?.timer ?? setTimeout(take, wait, key) });
    },
  });
  const off = saved.listen(link.saved);
  return {
    ...link,
    close() {
      off();
      waiting.forEach(({ timer }) => clearTimeout(timer));
      link.close();
    },
  };
}
