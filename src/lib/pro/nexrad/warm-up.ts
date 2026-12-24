/**
 * The browser compiles a program the first time it runs, so the first
 * velocity picture took about 30 ms longer to unfold than later ones. The
 * decode worker unfolds a small made-up tilt before anyone asks: after its
 * first picture is out, and only when it has nothing to do. Nothing is
 * downloaded for it.
 */
import { unfoldSweep } from "./dealias";
import type { Sweep } from "./sweep";

const KT = 1.943844;
/** Its Nyquist velocity and its wind (m/s): folded, so that every part of the program has something to do. */
const VN = 25;
const WIND = 34;

/** A tilt of a folded wind with gaps and noise. */
export function madeUpTilt(nRadials: number, nGates: number): Sweep {
  const data = new Uint8Array(nRadials * nGates);
  for (let r = 0; r < nRadials; r++)
    for (let g = 0; g < nGates; g++) {
      if ((r * 7 + g * 13) % 11 === 0 || (g % 90 > 70 && r % 40 < 12)) continue;
      const v = WIND * Math.cos((r / nRadials) * 2 * Math.PI) * Math.min(1, g / 60) + ((r * 31 + g * 17) % 7) - 3;
      data[r * nGates + g] = Math.round((v - 2 * VN * Math.round(v / (2 * VN))) * 2) + 129;
    }
  return {
    lat: 35, lon: -97, heightM: 300, time: 0, elevation: 0.5, nRadials, nGates, firstGateKm: 2.125, gateKm: 0.25,
    azStart: Float32Array.from({ length: nRadials }, (_, r) => (r * 360) / nRadials), azWidth: new Float32Array(nRadials).fill(360 / nRadials),
    data, table: Float32Array.from({ length: 256 }, (_, l) => (l < 2 ? NaN : ((l - 129) / 2) * KT)), special: [], nyquist: new Float32Array(nRadials).fill(VN * KT),
  };
}

/** Two short steps instead of one: a real job that comes in between only waits for the one that's running (about 20 ms). */
export const WARM_UP = [() => void unfoldSweep(madeUpTilt(90, 100)), () => void unfoldSweep(madeUpTilt(360, 300))];

/** So long nothing may have happened before the next step (ms). */
const QUIET = 400;

/** Runs `steps` once, one at a time, whenever no real job has been running for a moment. */
export class WhenIdle {
  private running = 0;
  private open = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly left: (() => void)[];

  constructor(steps: readonly (() => void)[]) {
    this.left = [...steps];
  }

  /** A real job begins: nothing else until it's done. */
  begin() {
    this.running++;
    clearTimeout(this.timer);
  }

  /** It's done. `shown`: with a picture, the first of which has to be out before anything runs here. */
  end(shown = false) {
    this.running--;
    this.open ||= shown;
    this.plan();
  }

  /** The steps aren't needed anymore. */
  drop() {
    this.left.length = 0;
    clearTimeout(this.timer);
  }

  private plan() {
    clearTimeout(this.timer);
    if (this.running || !this.open || !this.left.length) return;
    this.timer = setTimeout(() => {
      this.left.shift()?.();
      this.plan();
    }, QUIET);
  }
}
