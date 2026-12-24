/**
 * The elevation tiles this page has had, cleaned (./elevation) and ready to draw. The browser keeps the files, but
 * fetching, unpacking and cleaning them again took up to seconds; from here going back, turning shading on again and 3D
 * over a shaded map cost nothing. Two that want the same tile wait for one request.
 */

/** RGBA, heights in Terrarium's encoding. */
export type Pixels = Uint8ClampedArray<ArrayBuffer>;

export class ElevationTiles {
  /** Oldest first. */
  private readonly kept = new Map<string, Pixels>();
  private readonly coming = new Map<string, { px: Promise<Pixels>; stop: AbortController; waiting: number }>();

  constructor(
    private readonly load: (key: string, signal: AbortSignal) => Promise<Pixels>,
    private readonly keep: number,
  ) {}

  /** One tile ("z/x/y"). `signal`: nobody waits for it here any more; without anyone else waiting it isn't worth its data. */
  async get(key: string, signal: AbortSignal): Promise<Pixels> {
    const here = this.kept.get(key);
    if (here) {
      this.kept.delete(key);
      this.kept.set(key, here);
      return here;
    }
    const one = this.coming.get(key) ?? this.start(key);
    one.waiting++;
    const leave = () => {
      if (--one.waiting) return;
      if (this.coming.get(key) === one) this.coming.delete(key);
      one.stop.abort();
    };
    signal.addEventListener("abort", leave, { once: true });
    try {
      return await one.px;
    } finally {
      signal.removeEventListener("abort", leave);
    }
  }

  private start(key: string) {
    const stop = new AbortController();
    const px = this.load(key, stop.signal);
    const one = { px, stop, waiting: 0 };
    this.coming.set(key, one);
    const over = () => this.coming.get(key) === one && this.coming.delete(key);
    px.then((p) => {
      over();
      this.kept.set(key, p);
      if (this.kept.size > this.keep) this.kept.delete(this.kept.keys().next().value!);
    }, over);
    return one;
  }
}
