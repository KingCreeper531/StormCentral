/**
 * The right time, on a server whose clock is wrong. Everything here that asks "is this warning over?" goes by the clock:
 * two hours fast, and every tornado warning is gone from the map without a word. So the time the National Weather Service
 * puts on its own answers is compared with ours, and when ours is off by more than two minutes, `Date` tells theirs in
 * this whole process until it's right again. /api/health says so.
 */
const OFF_MS = 2 * 60_000;
/** Two answers that say the same, give or take. */
const AGREE_MS = 60_000;

interface State {
  real: DateConstructor;
  realNow: () => number;
  /** Added to our clock. */
  offset: number;
  checked: boolean;
  /** What one answer said that would turn the clock on. */
  ahead: number | null;
  installed: boolean;
}
/** One per process: Next.js has this module more than once. */
const g = globalThis as typeof globalThis & { __stormcentralClock?: State };
const s = (g.__stormcentralClock ??= { real: Date, realNow: Date.now.bind(Date), offset: 0, checked: false, ahead: null, installed: false });

const now = () => s.realNow() + s.offset;

function install() {
  if (s.installed) return;
  s.installed = true;
  const Real = s.real;
  Real.now = now;
  const Told: DateConstructor = new Proxy(Real, {
    construct: (target, args, as) => Reflect.construct(target, args.length ? args : [now()], as === Told ? target : as) as Date,
    apply: () => new Real(now()).toString(),
  });
  globalThis.Date = Told;
}

/** What an answer's headers say about our clock. `sentAt`: when it was asked for, by our own clock (`ownTime`). */
export function compareClock(headers: Pick<Headers, "get">, sentAt: number): void {
  const said = s.real.parse(headers.get("date") ?? "");
  if (!Number.isFinite(said)) return;
  // An answer from a cache on the way was written that many seconds ago.
  const theirs = said + (Number(headers.get("age")) || 0) * 1000;
  const got = s.realNow();
  // Written some time between asking and getting it: only what neither end explains counts.
  const off = theirs < sentAt ? theirs - sentAt : theirs > got ? theirs - got : 0;
  let next = Math.abs(off) > OFF_MS ? off : 0;
  // Turning the clock back never ends a warning too soon. Turning it on would, so a second answer has to agree.
  if (next > s.offset + AGREE_MS) {
    const sure = s.ahead !== null && Math.abs(s.ahead - next) < AGREE_MS;
    s.ahead = next;
    if (!sure) next = s.offset;
  } else s.ahead = null;
  s.checked = true;
  if (Math.abs(next - s.offset) < (next ? AGREE_MS : 1)) return;
  s.offset = next;
  if (next) install();
  console.error(next ? `[clock] this server's clock is ${Math.round(Math.abs(next) / 1000)} s ${next < 0 ? "fast" : "slow"}: going by the weather service's` : "[clock] this server's clock is right again");
}

export const ownTime = () => s.realNow();

/** For /api/health: "right", "checking" until the weather service has answered, or how many seconds ours is fast (+) or slow (-). */
export const clockState = (): "right" | "checking" | { offBySeconds: number } => (s.offset ? { offBySeconds: Math.round(-s.offset / 1000) } : s.checked ? "right" : "checking");
