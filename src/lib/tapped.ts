import type { WeatherAlert } from "./api/types";

/**
 * Where somebody last tapped a warning on the map: only the topmost one opens, and of two with the same border the other
 * can't even be seen. The opened one names the rest (components/radar/also-here).
 */
export interface Tapped {
  /** What holds there, the topmost first; one can be named twice. */
  ids: string[];
  /** The very spot. */
  at: { lat: number; lng: number };
  /** Everything on the map then: a zone alert sent anew has another id, and nothing in it that names the one before. */
  was: readonly WeatherAlert[];
  /** Everything on the map, as new as the map has it. */
  alerts: readonly WeatherAlert[];
  open: (id: string) => void;
  /** Another country's warning at the same spot, that this one was opened instead of. */
  abroad?: Abroad;
}
export interface Abroad {
  /** ISO 3166-1, two letters. */
  country: string;
  open: () => void;
}
/** `told`: the opened warning, which hears of a new one. `abroad`: what the layer of other countries' warnings has at a spot, while it's on. */
export const tapped: { last?: Tapped; told?: () => void; abroad?: (at: Tapped["at"]) => Abroad | undefined } = {};
export function setTapped(last?: Tapped): void {
  tapped.last = last;
  tapped.told?.();
}
