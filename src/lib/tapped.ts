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
}
/** `told`: the opened warning, which hears of a new one. */
export const tapped: { last?: Tapped; told?: () => void } = {};
export function setTapped(last?: Tapped): void {
  tapped.last = last;
  tapped.told?.();
}
