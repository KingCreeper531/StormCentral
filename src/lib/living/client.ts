/** Loads the living map's pictures (./now) in the browser. */
import { HttpError, withTimeout } from "../api/http";
import { deviceSavesData } from "../radar/sharp-ground";
import type { PieceKind } from "./ground-layer";
import { LIVING_URL, type Living } from "./now";

export async function fetchLiving(signal?: AbortSignal): Promise<Living> {
  const res = await fetch(LIVING_URL, { signal: withTimeout(signal, 20_000) });
  if (!res.ok) throw new HttpError(`HTTP ${res.status}`, res.status, LIVING_URL);
  return (await res.json()) as Living;
}

/** A picture, or null: it doesn't come, and its part of the ground stays out. */
export async function loadPicture(url: string, signal: AbortSignal): Promise<ImageBitmap | null> {
  try {
    const res = await fetch(url, { signal: withTimeout(signal, 30_000) });
    if (!res.ok) return null;
    // The numbers in it are no colors: nobody may make them nicer.
    return await createImageBitmap(await res.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  } catch {
    return null;
  }
}

/** Pieces kept beyond those in view, so that going back a little loads nothing. */
const KEPT = 24;
const AT_ONCE = 4;

/** Loads the pieces in view, a few at a time, and lets go of those far away. */
export class PieceLoader {
  /** In the order they were last wanted. */
  private readonly have = new Set<string>();
  private readonly loading = new Map<string, AbortController>();
  private wanted: string[] = [];
  private stopped = false;

  constructor(
    private readonly kinds: readonly PieceKind[],
    private readonly urlOf: (kind: PieceKind, piece: string) => string,
    private readonly give: (key: string, image: ImageBitmap | null) => void,
    private readonly load = loadPicture,
  ) {}

  want(pieces: readonly string[]) {
    this.wanted = this.kinds.flatMap((k) => pieces.map((p) => `${k}/${p}`));
    const now = new Set(this.wanted);
    for (const [key, ctl] of this.loading) if (!now.has(key)) ctl.abort();
    for (const key of this.wanted) if (this.have.delete(key)) this.have.add(key);
    for (const key of this.have) {
      if (this.have.size <= this.wanted.length + KEPT) break;
      if (now.has(key)) continue;
      this.have.delete(key);
      this.give(key, null);
    }
    this.next();
  }

  private next() {
    if (this.stopped) return;
    for (const key of this.wanted) {
      if (this.loading.size >= AT_ONCE) return;
      if (this.have.has(key) || this.loading.has(key)) continue;
      const [kind, piece] = key.split("/") as [PieceKind, string];
      const ctl = new AbortController();
      this.loading.set(key, ctl);
      void this.load(this.urlOf(kind, piece), ctl.signal).then((image) => {
        this.loading.delete(key);
        if (this.stopped || ctl.signal.aborted) image?.close();
        else {
          // One that doesn't come isn't asked for again before the map is opened anew: the wide picture is there instead.
          this.have.add(key);
          if (image) this.give(key, image);
        }
        this.next();
      });
    }
  }

  stop() {
    this.stopped = true;
    for (const ctl of this.loading.values()) ctl.abort();
    for (const key of this.have) this.give(key, null);
  }
}

interface Battery {
  level: number;
  charging: boolean;
}
/** A device that saves data, or whose battery is nearly empty: it doesn't get the living map by itself, also when it was switched on on another device. */
export async function savesEnergy(): Promise<boolean> {
  if (deviceSavesData()) return true;
  try {
    const b = await (navigator as { getBattery?: () => Promise<Battery> }).getBattery?.();
    return !!b && !b.charging && b.level <= 0.2;
  } catch {
    return false;
  }
}
