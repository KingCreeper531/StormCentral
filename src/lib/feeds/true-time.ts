/**
 * The right time, on a server whose clock is wrong. "Is this warning over?" goes by the clock: two hours fast, and every
 * tornado warning is gone from the map without a word. So our clock is compared with the time other services put on
 * their answers (`Date`), and what is about the time of day goes by `trueNow` instead. /api/health says so.
 *
 * How long ago something was (how old a stored answer is, when to ask again) stays with the server's own clock, which
 * runs evenly even when it's wrong. Going by a corrected one, a stored answer would count as fresh for hours once the
 * time is put back.
 *
 * Another's time may be wrong too, or an old answer kept on the way. Putting ours back can only show a warning a little
 * longer, so the weather service's word is enough for that. Putting it forward ends warnings, so it takes two services
 * that say the same; and our own clock counts as one of them when it agrees.
 */
const OFF_MS = 2 * 60_000;
const AGREE_MS = 10_000;
/** What one service said counts for the next one's this long. */
const WITNESS_MS = 10 * 60_000;
const WEATHER_SERVICE = "api.weather.gov";

interface State {
  /** Added to our clock. */
  offset: number;
  checked: boolean;
  /** What each service last said our clock is off by, and when (by our clock). */
  said: Map<string, { off: number; at: number }>;
}
/** One per process: Next.js has this module more than once. */
const g = globalThis as typeof globalThis & { __stormcentralClock?: State };
const s = (g.__stormcentralClock ??= { offset: 0, checked: false, said: new Map() });

/** The time of day. In a browser or the phone app, simply the device's. */
export const trueNow = () => Date.now() + s.offset;
/** A moment noted by our own clock, as time of day. */
export const trueTime = (own: number) => own + s.offset;

/** What an answer from `host` says about our clock. `sentAt`: when it was asked for (Date.now()). */
export function compareClock(host: string, headers: Pick<Headers, "get">, sentAt: number): void {
  const date = Date.parse(headers.get("date") ?? "");
  if (!Number.isFinite(date)) return;
  // An answer from a cache on the way was written that many seconds ago.
  const theirs = date + (Number(headers.get("age")) || 0) * 1000;
  const got = Date.now();
  // Written some time between asking and getting it: only what neither end explains counts.
  const off = theirs < sentAt ? theirs - sentAt : theirs > got ? theirs - got : 0;
  const next = Math.abs(off) > OFF_MS ? off : 0;
  const agreed = [...s.said].some(([other, w]) => other !== host && got - w.at < WITNESS_MS && Math.abs(w.off - next) < AGREE_MS);
  s.said.set(host, { off: next, at: got });
  if (host === WEATHER_SERVICE) s.checked = true;
  if (Math.abs(next - s.offset) < AGREE_MS && next !== 0) return;
  if (next === s.offset) return;
  const allowed = next === 0 || agreed || (host === WEATHER_SERVICE && next < s.offset);
  if (!allowed) return;
  s.offset = next;
  console.error(next ? `[clock] this server's clock is ${Math.round(Math.abs(next) / 1000)} s ${next < 0 ? "fast" : "slow"}: warnings go by the weather service's` : "[clock] this server's clock is right again");
}

/** For /api/health: "right", "checking" until the weather service has answered, or how many seconds ours is fast (+) or slow (-). */
export const clockState = (): "right" | "checking" | { offBySeconds: number } => (s.offset ? { offBySeconds: Math.round(-s.offset / 1000) } : s.checked ? "right" : "checking");
