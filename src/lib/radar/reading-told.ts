/**
 * When a screen reader is told of what the radar shows (reading-words.ts). Of ordinary weather when its kind changes,
 * and the same kind again only after half an hour. Of a strong storm or freezing rain when it gets worse for the place:
 * it's new, or hail or ice comes with it, or half the minutes until then have gone, or it's here. Never for numbers that only wobble.
 */
import type { Danger, ReadingSaid, Weather } from "./reading-words";

const MIN = 60_000;
/** The same ordinary weather is told again after this long. */
export const AGAIN_MS = 30 * MIN;
/** Of danger it's told at most this often. */
export const DANGER_MS = 3 * MIN;
/** Danger is over once it's been gone this long: a storm drops out of a scan now and then. */
export const OVER_MS = 5 * MIN;
/** And when it has been further off this long, it's another one; after one that was here already when that's over. */
export const ANOTHER_MS = 10 * MIN;

type Said = Pick<ReadingSaid, "weather" | "danger">;

/** Told this close, in minutes, the next is that it's here. */
const CLOSE_MIN = 5;
const worse = (d: Danger, than: Danger) => (d.hail && !than.hail) || (d.ice && !than.ice) || (d.minutes < than.minutes && d.minutes <= (than.minutes > CLOSE_MIN ? than.minutes / 2 : 0));
const further = (d: Danger, than: Danger) => d.minutes > than.minutes * 2;

/** What one place was told. `at` is a time in ms. */
export class Told {
  private last: Said | null = null;
  private when = new Map<Weather, number>();
  private danger = -Infinity;
  private further: number | null = null;
  private calm: number | null = null;

  /** How long to wait until `said` is told, 0 for now; null when there's nothing to tell. Asked with every new sentence. */
  wait(said: Said, at: number): number | null {
    const { last } = this;
    if (!last) return 0;
    const [d, before] = [said.danger, last.danger];
    // The ice that was told with a storm isn't news when the storm has passed.
    if (d && !(before && last.weather === "storm" && said.weather === "ice" && !worse({ ...d, minutes: Infinity }, before))) {
      this.calm = null;
      if (!before || last.weather !== said.weather) return Math.max(0, this.danger + DANGER_MS - at);
      if (worse(d, before)) return Math.max(0, this.danger + DANGER_MS - at);
      if (!further(d, before)) this.further = null;
      else if (at - (this.further ??= at) >= (before.minutes === 0 ? OVER_MS : ANOTHER_MS)) return 0;
      return null;
    }
    this.further = null;
    const again = (this.when.get(said.weather) ?? -Infinity) + AGAIN_MS;
    if (before) return Math.max(0, again - at, (this.calm ??= at) + OVER_MS - at);
    return said.weather === last.weather ? null : Math.max(0, again - at);
  }

  /** It was told. */
  tell(said: Said, at: number): void {
    this.last = said;
    this.when.set(said.weather, at);
    if (said.danger) this.danger = at;
    this.further = this.calm = null;
  }
}
