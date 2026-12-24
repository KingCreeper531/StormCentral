import { clockOff } from "./alerts";
import { clockOffset, setClock, setListClock } from "./feeds/true-time";

/**
 * Learns how wrong this device's clock is (feeds/true-time.ts has the time that follows from it), and notices when it's
 * set while the page is open.
 *
 * Our server's word counts, both ways: the `Date` of an answer that no cache kept. Until it has spoken, a list of alerts
 * from the weather service that seems to be from long ago tells of a clock that is fast (`clockOff`): the browser asks it
 * directly, and that answer may be here first.
 */
const OFF_MS = 60_000;
/** Two answers never agree to the second. */
const SAME_MS = 10_000;
/** The device's clock and the one that counts evenly since the page was opened don't drift this far apart by themselves. */
const JUMP_MS = 30_000;

let heard = false;
const listeners = new Set<() => void>();

/** Calls `changed` when it turns out that the clock is wrong, or by how much, or that it was put right. */
export function onClockChange(changed: () => void): () => void {
  listeners.add(changed);
  return () => void listeners.delete(changed);
}

function set(offset: number, checked: boolean) {
  const same = Math.abs(offset - clockOffset()) < SAME_MS && (offset === 0) === (clockOffset() === 0);
  setClock(same ? clockOffset() : offset, checked);
  if (!same) for (const tell of [...listeners]) tell();
}

/** (Android's background runner has no `performance`; nothing is loaded there for long.) */
const evenly = () => (typeof performance === "undefined" ? Date.now() : performance.now());
let last = { own: Date.now(), even: evenly() };

/**
 * Whether the clock was set since the last look. Set back, it's sure: nothing else makes less time pass. Forward may
 * also be a night in which the device slept: only when that is just what it was wrong by, somebody has put it right.
 * True means that the server has to be asked.
 */
export function clockWasSet(): boolean {
  const now = { own: Date.now(), even: evenly() };
  const jump = now.own - last.own - (now.even - last.even);
  last = now;
  if (Math.abs(jump) < JUMP_MS) return false;
  setListClock(0); // said of the clock as it was
  const off = clockOffset();
  if (jump < 0) set(Math.abs(off - jump) > OFF_MS ? off - jump : 0, true);
  else if (off && Math.abs(off - jump) < OFF_MS) set(0, true);
  return true;
}

/** What an answer of our own server says. `sentAt`: when it was asked for (`moment()`). */
export function hearServer(res: Pick<Response, "headers">, sentAt: ReturnType<typeof moment>): void {
  // One that was kept on the way or by the browser has an old date.
  if (!/no-store/.test(res.headers.get("cache-control") ?? "") || Number(res.headers.get("age")) > 0) return;
  hearDate(res.headers.get("date"), sentAt);
}

/** The `Date` of an answer that came straight from where it was written. */
export function hearDate(written: string | null | undefined, sentAt: ReturnType<typeof moment>): void {
  const date = Date.parse(written ?? "");
  const got = moment();
  // Asleep or set in between: the two ends don't belong together.
  if (!Number.isFinite(date) || Math.abs(got.own - sentAt.own - (got.even - sentAt.even)) > 1_000) return;
  clockWasSet();
  // Written some time between asking and getting it; the date has whole seconds.
  const off = date + 1_000 < sentAt.own ? date + 1_000 - sentAt.own : date > got.own ? date - got.own : 0;
  heard = true;
  set(Math.abs(off) > OFF_MS ? off : 0, true);
}
export const moment = () => ({ own: Date.now(), even: evenly() });

/** When the weather service's list of alerts last changed, by its own clock. */
export function hearList(changed: string | undefined): void {
  if (typeof window === "undefined") return;
  const off = clockOff(changed, Date.now());
  setListClock(off);
  if (off && !heard) set(off, true);
}

/** Asks our server the time, by the smallest answer nobody keeps. */
let asking = false;
export async function askTheTime(): Promise<void> {
  if (asking) return;
  asking = true;
  const sentAt = moment();
  await fetch("/api/auth/me", { cache: "no-store" }).then((res) => hearServer(res, sentAt), () => {});
  asking = false;
}
export const serverHasSpoken = () => heard;
