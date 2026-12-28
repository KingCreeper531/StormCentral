import type { StormCell } from "./storm-cells";
import { askedLook } from "./tvs-look.browser";

/**
 * Which rotations have a small triangle (lib/tvs-rule), put into the storm list where it's made. Our own server asks the
 * rule, once for everybody. The Windows app's (ON_DEMAND) asks ours, as the Android app does (./tvs-look.browser). The
 * copy on Vercel starts anew all the time and remembers nothing, so there every triangle is as large as ever.
 */
export async function withLook(cells: StormCell[]): Promise<StormCell[]> {
  if (typeof window !== "undefined" || process.env.ON_DEMAND) return askedLook(cells);
  // (Written out here, so that the Android build leaves the server's code away: it makes the pages with this file too.)
  if (process.env.NEXT_PUBLIC_BUILD_TARGET !== "mobile" && !process.env.VERCEL) {
    try {
      return await (await import("../server/tvs-judge")).judge(cells);
    } catch (err) {
      console.error("[tvs]", err instanceof Error ? err.message : err);
    }
  }
  return cells;
}
