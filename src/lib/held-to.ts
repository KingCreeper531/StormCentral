/** How warm or cold an hour may be made beside its word: an airport's heat (lib/aviation/heat) and Canada's mix (lib/canada-mix) go by it. */
import { EITHER_C, FREEZES_C } from "./aviation/now";
import { isIce as isIceCode, isSnow, isStorm } from "./day-chance";

/** What an airport's snow counts at, at most (`EITHER_C`), and where rain begins to freeze (`FREEZES_C`): rain stays just above it, or its hours would count as ice (`iceEnd` in lib/weather/sentences). */
const holds = (code: number | null | undefined): [least: number, most: number] =>
  code == null || code < 51 || isStorm(code) ? [-Infinity, Infinity] : isIceCode(code) ? [-Infinity, FREEZES_C] : code === 68 || code === 69 || isSnow(code) ? [-Infinity, EITHER_C] : [FREEZES_C + 0.01, Infinity];
/**
 * How far a temperature may be moved beside its word, which was chosen by the forecast's own: rain not below 33 °F, snow not
 * above 37, freezing rain not above 33, or it read "30° / Light rain" without a word of ice, and "43° / Snow". Where the
 * forecast is past that line already, no further. It held 23 of 2,539 looks, and the number was as good as without.
 */
export function heldTo(codes: readonly (number | null | undefined)[], was: number, by: number): number {
  const all = codes.map(holds);
  const [least, most] = [Math.max(...all.map(([x]) => x)), Math.min(...all.map(([, x]) => x))];
  return by < 0 ? Math.max(by, Math.min(0, least - was)) : Math.min(by, Math.max(0, most - was));
}
