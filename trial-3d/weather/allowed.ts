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
/** "still": shadows and windows only while the map rests. */
export type Much = "all" | "still" | "none";

export function allowed(d: Device): Much {
  if (d.lessMotion || d.saveData) return "none";
  if (d.battery !== null && !d.charging && d.battery <= 0.2) return "none";
  if ((d.memory !== null && d.memory <= 2) || (d.cores !== null && d.cores <= 2)) return "none";
  return (d.memory !== null && d.memory <= 4) || (d.cores !== null && d.cores <= 4) ? "still" : "all";
}

/** So many pictures of the moving map before a judgment. */
export const PICTURES = 40;
/** Slower than 40 pictures a second, it gets less. */
export const SLOW_MS = 25;

/** One step down when the pictures of the moving map take too long; never up again while the page is open. `gaps`: milliseconds from picture to picture. */
export function afterMoving(much: Much, gaps: readonly number[]): Much {
  if (much === "none" || gaps.length < PICTURES) return much;
  const middle = [...gaps].sort((a, b) => a - b)[gaps.length >> 1]!;
  return middle <= SLOW_MS ? much : much === "all" ? "still" : "none";
}

/** What the browser tells about this device. */
export async function thisDevice(): Promise<Device> {
  const n = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number; getBattery?: () => Promise<{ level: number; charging: boolean }> };
  const power = await n.getBattery?.().catch(() => null);
  return {
    lessMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    saveData: !!n.connection?.saveData,
    battery: power?.level ?? null,
    charging: power?.charging ?? true,
    memory: n.deviceMemory ?? null,
    cores: n.hardwareConcurrency ?? null,
  };
}
