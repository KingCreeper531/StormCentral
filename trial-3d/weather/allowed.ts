/**
 * Whether this device should have the light and the weather at all, and how much of it. The person's setting comes first
 * (off by default); then the device has its say, and last how long its pictures really take.
 */
export interface Device {
  /** "Less motion" in the system's settings. */
  lessMotion: boolean;
  saveData: boolean;
  /** 0 to 1, and null where the browser doesn't tell (Safari, Firefox). */
  battery: number | null;
  charging: boolean;
  /** GB, and processor cores; null where the browser doesn't tell. */
  memory: number | null;
  cores: number | null;
}
export function allowed(d: Device): boolean {
  if (d.lessMotion || d.saveData) return false;
  if (d.battery !== null && !d.charging && d.battery <= 0.2) return false;
  return !((d.memory !== null && d.memory <= 2) || (d.cores !== null && d.cores <= 2));
}

/** So many pictures of the moving map before a judgment. */
export const PICTURES = 40;
/** Fewer than 40 pictures a second. An iPhone in its low power mode makes 30, so that turns it off as well: Safari doesn't tell about the battery. */
export const SLOW_MS = 25;

/** Whether the pictures of the moving map take too long. Then it stays off while the page is open. `gaps`: milliseconds from picture to picture. */
export function tooSlow(gaps: readonly number[]): boolean {
  return gaps.length >= PICTURES && [...gaps].sort((a, b) => a - b)[gaps.length >> 1]! > SLOW_MS;
}

type Power = EventTarget & { level: number; charging: boolean };
type Told = Navigator & { connection?: EventTarget & { saveData?: boolean }; deviceMemory?: number; getBattery?: () => Promise<Power> };
const LESS_MOTION = "(prefers-reduced-motion: reduce)";

/** Tells whether it's allowed on this device, at once and whenever that changes: a setting, the battery, the pictures of `map`. */
export function watchDevice(map: { on: (e: "render", f: () => void) => unknown; off: (e: "render", f: () => void) => unknown; isMoving: () => boolean }, tell: (on: boolean) => void): () => void {
  const n = navigator as Told;
  const motion = matchMedia(LESS_MOTION);
  let power: Power | null = null;
  let slow = false;
  let said: boolean | null = null;
  let over = false;
  const look = () => {
    if (over) return;
    const on = !slow && allowed({ lessMotion: motion.matches, saveData: !!n.connection?.saveData, battery: power?.level ?? null, charging: power?.charging ?? true, memory: n.deviceMemory ?? null, cores: n.hardwareConcurrency ?? null });
    if (on !== said) tell((said = on));
  };
  let before = 0;
  let gaps: number[] = [];
  const picture = () => {
    const at = performance.now();
    // Only while it's on, and from one picture of a movement to the next of the same.
    if (map.isMoving() && said) {
      if (before && at - before < 1000) gaps.push(at - before);
      before = at;
      if (gaps.length < PICTURES) return;
      slow = tooSlow(gaps);
      gaps = [];
      if (slow) look();
    } else before = 0;
  };
  motion.addEventListener("change", look);
  n.connection?.addEventListener?.("change", look);
  map.on("render", picture);
  void n.getBattery?.().then(
    (p) => {
      power = p;
      for (const e of ["levelchange", "chargingchange"]) p.addEventListener(e, look);
      look();
    },
    () => {},
  );
  look();
  return () => {
    over = true;
    motion.removeEventListener("change", look);
    n.connection?.removeEventListener?.("change", look);
    for (const e of ["levelchange", "chargingchange"]) power?.removeEventListener(e, look);
    map.off("render", picture);
  };
}
