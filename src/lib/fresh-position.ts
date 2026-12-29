/** Asking the device anew where it is, for a press on My location. What follows it by itself is in ./device-position. */
import { desktopBridge } from "./native/desktop";
import { fixQuality, isUsableFix, type FreshPositionOptions, QUICK_FIX_MS } from "./device-position";

/** The Linux app's browser has nobody to ask where it is: "position unavailable" comes at once, and nothing after it. */
export const NO_FIX_ON_LINUX = "The Linux app can't find out where you are.";

/** Of two fixes, the one to keep: usable beats unusable, then newer and tighter. */
export function betterFix(a: GeolocationPosition | null, b: GeolocationPosition, now: number): GeolocationPosition {
  if (!a) return b;
  const ua = isUsableFix(a, now);
  const ub = isUsableFix(b, now);
  if (ua !== ub) return ub ? b : a;
  const qa = fixQuality(a, now);
  const qb = fixQuality(b, now);
  if (!ub && qa.ageMs !== qb.ageMs) return qb.ageMs < qa.ageMs ? b : a;
  return qb.accuracyM <= qa.accuracyM ? b : a;
}
const QUICK_SETTLE_MS = 1_200;
/** `quick`: after "position unavailable", a fix may still follow this soon. */
const QUICK_UNAVAILABLE_MS = 2_500;

export class PositionError extends Error {
  constructor(
    message: string,
    readonly denied = false,
  ) {
    super(message);
    this.name = "PositionError";
  }
}

/**
 * Watches the GPS until a fresh, precise fix arrives, then resolves with it.
 * If the time runs out, settles for the best fresh fix seen; stale or vague
 * fixes are never returned, so a cached location from elsewhere can't win.
 */
export function getFreshPosition(geo: Geolocation, opts: FreshPositionOptions = {}): Promise<GeolocationPosition> {
  const { timeoutMs = 20_000, goodAccuracyM = opts.quick ? 3_000 : 100, quick = false, final = desktopBridge()?.platform === "linux", now = Date.now } = opts;
  return new Promise((resolve, reject) => {
    let best: GeolocationPosition | null = null;
    let done = false;
    let watchId: number | null = null;

    let soon: ReturnType<typeof setTimeout> | undefined;

    const finish = (pos: GeolocationPosition | null, err?: PositionError) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(soon);
      if (watchId != null) geo.clearWatch(watchId);
      if (pos) resolve(pos);
      else reject(err ?? new PositionError("Couldn't get a current location fix. Try again with a clear view of the sky."));
    };
    let soonAt = Infinity;
    const settle = () => finish(best && isUsableFix(best, now()) ? best : null);
    // Quick: the browser's own limit (below) starts once it's allowed; this one only ends a question left open.
    const timer = setTimeout(settle, quick ? Math.max(timeoutMs, 120_000) : timeoutMs);
    const settleIn = (ms: number) => {
      if (now() + ms >= soonAt) return;
      clearTimeout(soon);
      soonAt = now() + ms;
      soon = setTimeout(settle, ms);
    };

    watchId = geo.watchPosition(
      (pos) => {
        best = betterFix(best, pos, now());
        if (isUsableFix(pos, now()) && fixQuality(pos, now()).accuracyM <= goodAccuracyM) finish(pos);
        else if (quick && isUsableFix(pos, now())) settleIn(QUICK_SETTLE_MS);
        // Only roughly the county, or the internet provider's town: the browser counts it as an answer and sets no limit
        // any more. A better one gets as long as a first one, then the town is typed. Many computers never get further.
        else if (quick) settleIn(QUICK_FIX_MS);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) finish(null, new PositionError("Location permission denied", true));
        else if (final && err.code === err.POSITION_UNAVAILABLE && !best) finish(null, new PositionError(NO_FIX_ON_LINUX));
        // Timeouts and "unavailable" can be followed by a fix while the GPS warms up; the overall timer decides.
        else if (quick) settleIn(err.code === err.TIMEOUT ? 0 : QUICK_UNAVAILABLE_MS);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: quick ? QUICK_FIX_MS : timeoutMs },
    );
    // A watch that reported synchronously and finished before the id existed.
    if (done && watchId != null) geo.clearWatch(watchId);
  });
}
