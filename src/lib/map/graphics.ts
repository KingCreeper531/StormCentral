/**
 * When a map's graphics are taken away: a phone does that to an app in the background, any device when the graphics
 * driver starts anew. MapLibre puts its map back together by itself once they return, but lost in the map's first moments
 * it came back without a warning's outline, or with the land solid red. So the map is built anew instead, as after a
 * change of theme (components/map/map-view), and not without end.
 */
export type Graphics = "fine" | "waiting" | "gone";

/** Lost again this soon after the last time, they'd most likely be lost again. */
const AGAIN_MS = 60_000;
/** The graphics driver takes a moment to be back: a map that can't be built is tried again after these. */
const TRIES_MS = [1_000, 3_000];

interface Page {
  hidden: boolean;
  addEventListener(type: "visibilitychange", f: () => void): void;
  removeEventListener(type: "visibilitychange", f: () => void): void;
}

export class GraphicsWatch {
  private last = -Infinity;
  private failures = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private asleep = false;

  constructor(
    private readonly tell: (g: Graphics) => void,
    private readonly page: Page = document,
    private readonly clock: () => number = () => Date.now(),
  ) {}

  /** The map's graphics are gone. */
  readonly lost = () => {
    // In the background that's what phones do, however often: it doesn't count.
    if (!this.page.hidden) {
      const now = this.clock();
      const again = Math.abs(now - this.last) < AGAIN_MS;
      this.last = now;
      if (again) return this.giveUp();
    }
    this.build(0);
  };

  /** A map couldn't be built. */
  readonly failed = () => {
    const wait = TRIES_MS[this.failures++];
    if (wait == null) this.giveUp();
    else this.build(wait);
  };
  readonly built = () => void (this.failures = 0);

  /** "Try again". */
  readonly tryAgain = () => {
    this.last = -Infinity;
    this.failures = 0;
    this.build(0);
  };

  readonly stop = () => {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.page.removeEventListener("visibilitychange", this.wake);
    this.asleep = false;
  };

  private giveUp() {
    this.stop();
    this.tell("gone");
  }
  private build(wait: number) {
    this.stop();
    this.tell("waiting");
    this.timer = setTimeout(this.wake, wait);
  }
  /** Builds, but not for nobody: a page in the background would only lose it again. */
  private readonly wake = () => {
    if (!this.page.hidden) {
      this.stop();
      this.tell("fine");
    } else if (!this.asleep) {
      this.asleep = true;
      this.page.addEventListener("visibilitychange", this.wake);
    }
  };
}
