/**
 * The right time, wherever the clock is wrong. "Is this warning over?" goes by the clock: two hours fast, and a tornado
 * warning in effect is gone from the map without a word. So whatever is about the time of day goes by `trueNow`:
 *  - on our server, its clock corrected by the time other services put on their answers (`compareClock`);
 *  - in a page, the device's corrected by what our server says (`setClock`, by device-clock.ts).
 *
 * How long ago something was (how old a stored answer is, when to ask again) stays with the machine's own clock, which
 * runs evenly even when it's wrong. Going by a corrected one, a stored answer would count as fresh for hours once the
 * time is put back. `trueTime` makes a time of day of a moment noted by it.
 */
interface State {
  /** Added to our own clock. */
  offset: number;
  /** Whether anything has said yet that the clock is right, or by how much it's wrong. */
  checked: boolean;
  /** Server: what each service last said our clock is off by, and when (by our clock). */
  said: Map<string, { off: number; at: number }>;
  /** Page: the same by the weather service's own list, which only tells of a clock that's fast (`clockOff`): 0 or below. */
  list: number;
  /**
   * Page: added to our own clock, a time that is surely past: when the weather service's list last changed, by its own
   * clock, and what went by since. Null without such a list.
   */
  surely: number | null;
}
/** One per process or page: Next.js has this module more than once. */
const g = globalThis as typeof globalThis & { __stormcentralClock?: State };
const s = (g.__stormcentralClock ??= { offset: 0, checked: false, said: new Map(), list: 0, surely: null });

/** The time of day. */
export const trueNow = () => Date.now() + s.offset;
/** A moment noted by our own clock (`Date.now()`, a query's `dataUpdatedAt`) as time of day. 0 is "never" and stays. */
export const trueTime = (own: number) => own && own + s.offset;
/** The other way: what our own clock says at that moment. */
export const ownTime = (time: number) => time - s.offset;

/**
 * Whether an end has passed. Hiding a warning that's in effect is the worst this app can do.
 *
 * On our server, by the corrected time (`now` is `trueNow()` there). In a page, only when every clock says so: the
 * device's own, our server's, which can be the wrong one too, and the weather service's. One that shows too long is gone
 * with the weather service's next list, which has only what's in effect.
 *
 * On a page that nobody has told the time (not yet, or in the Windows app, whose server has the same clock as the page),
 * only what ended before the weather service's list last changed, and as time goes by since: a few minutes late, and
 * never too soon. An alert that shows its end is better than one that's missing.
 *
 * `now` may be a moment long ago (the radar's archive): then it's about that one, never about today.
 */
export function isPast(end: number, now: number): boolean {
  if (typeof window === "undefined") return end <= now;
  if (!s.checked) return s.surely !== null && end <= now + s.surely;
  return end <= now + Math.min(0, -s.offset, s.list - s.offset);
}

/* ---------- In a page (device-clock.ts) ---------- */

export function setClock(offset: number, checked: boolean): void {
  s.offset = offset;
  s.checked = checked;
}
export const clockOffset = () => s.offset;
/** Whether anything has told this page the time (since its clock was set). */
export const clockIsSure = () => s.checked;
export function setListClock(offset: number): void {
  s.list = offset;
}
export const surelyPast = () => s.surely;
export function setSurelyPast(offset: number | null): void {
  s.surely = offset;
}

/* ---------- On our server ---------- */

const OFF_MS = 2 * 60_000;
const AGREE_MS = 10_000;
/** What one service said counts for the next one's this long. */
const WITNESS_MS = 10 * 60_000;
const WEATHER_SERVICE = "api.weather.gov";

/**
 * What an answer from `host` says about our clock. `sentAt`: when it was asked for (Date.now()).
 *
 * Another's time may be wrong too, or an old answer kept on the way. Putting ours back can only show a warning a little
 * longer, so the weather service's word is enough for that. Putting it forward ends warnings, so it takes two services
 * that say the same; and our own clock counts as one of them when it agrees.
 */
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
