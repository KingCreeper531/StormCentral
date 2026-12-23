/**
 * Settings that can't be seen, or can't work, without another one.
 *
 * Turning such a setting on turns on what it needs with it, at a sensible strength, and turning it off gives that back
 * as it was, unless the person has changed it since. What is there already is never touched. A store describes its
 * needs once (lib/map/style NEEDS) and makes every change through `changeWithNeeds`.
 */
export interface Need<S> {
  /** The setting that needs something. */
  id: string;
  isOn: (s: S) => boolean;
  /** What it needs is there. */
  isMet: (s: S) => boolean;
  /** What to switch on with it. */
  turnOn: Partial<S>;
  /** What it switched on is a view of its own (another radar, the warnings): it stays when the setting goes off again. */
  stays?: true;
}

/** What was there before a need switched something on, by the need's id. */
export type Lent<S> = Record<string, Partial<S>>;

export function changeWithNeeds<S extends object>(before: S, patch: Partial<S>, needs: readonly Need<S>[], lent: Lent<S> = {}): { settings: S; lent: Lent<S> } {
  let settings = { ...before, ...patch };
  const kept = { ...lent };
  for (const need of needs) {
    const keys = Object.keys(need.turnOn) as (keyof S)[];
    if (need.isOn(settings) && !need.isOn(before)) {
      delete kept[need.id];
      if (need.isMet(settings)) continue;
      const was: Partial<S> = {};
      for (const k of keys) was[k] = settings[k];
      if (!need.stays) kept[need.id] = was;
      settings = { ...settings, ...need.turnOn };
    } else if (!need.isOn(settings) && kept[need.id]) {
      // Only what is still as it was switched on: anything else is the person's own choice by now.
      for (const k of keys) if (settings[k] === need.turnOn[k] && k in kept[need.id]!) settings = { ...settings, [k]: kept[need.id]![k] };
      delete kept[need.id];
    }
  }
  return { settings, lent: kept };
}
