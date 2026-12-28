import type { AlertsResponse } from "./api/types";
import { clockOff } from "./alerts";
import { clockIsSure, clockOffset, setClock, setListClock, setSurelyPast, surelyPast } from "./feeds/true-time";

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
/** The weather service's list changes every few minutes; the time isn't further on than this after its last change. */
const LIST_AT_MOST_MS = 20 * 60_000;
/** The device's clock and the one that counts evenly since the page was opened don't drift this far apart by themselves. */
const JUMP_MS = 30_000;

let heard = false;
/** A device that slept this long may have missed a warning. */
const SLEPT_MS = 60_000;
/**
 * On Windows the even clock goes on while the device sleeps, but `watchClock`'s looks don't. Longer than the minute that
 * a browser makes a page in the background wait for its next one.
 */
const NO_LOOK_MS = 75_000;
let watched = 0;
/** When the device last woke, by its own clock; 0 for not since the page was opened. */
let wokeAt = 0;
const wakers = new Set<() => void>();

/** Calls `woke` as soon as it's noticed that the device, or only this page, slept a minute or more. The browser doesn't always say so: with a laptop's lid nothing may tell the page. */
export function onWake(woke: () => void): () => void {
  wakers.add(woke);
  return () => void wakers.delete(woke);
}

/** Whether the device slept since this moment by its own clock (a query's `dataUpdatedAt`): what's known from then says nothing about now. */
export const sleptSince = (at: number): boolean => at > 0 && at < wokeAt;

/** The clock was set, or may have been: the server is to be asked. */
let unsure = false;
/** ...and not only within the next few seconds. */
let askNow = false;
/** When the weather service's list last changed, by its clock, and when that was heard. */
let list: { changed: number; even: number } | null = null;
const listeners = new Set<() => void>();

/**
 * Calls `changed` when it turns out that the clock is wrong, or by how much, or that it was put right. `known`: what it
 * was off by when the caller last looked. If that has changed before it began to listen, it's told at once.
 */
export function onClockChange(changed: () => void, known = clockOffset()): () => void {
  listeners.add(changed);
  if (known !== clockOffset()) changed();
  return () => void listeners.delete(changed);
}

function set(offset: number, checked: boolean) {
  const same = Math.abs(offset - clockOffset()) < SAME_MS && (offset === 0) === (clockOffset() === 0);
  setClock(same ? clockOffset() : offset, checked);
  if (!same) for (const tell of [...listeners]) tell();
}

/** Without a connection nobody tells the time: then what the clock was off by when something was kept counts, until our server speaks. */
export const takeClock = (offset: number) => clockIsSure() || set(offset, true);

/** (Android's background runner has no `performance`; nothing is loaded there for long.) */
const evenly = () => (typeof performance === "undefined" ? Date.now() : performance.now());
let last = { own: Date.now(), even: evenly() };

/**
 * Looks whether the clock was set since the last look. Set back, it's sure: nothing else makes less time pass. Forward
 * may also be a night in which the device slept: only when that is just what it was wrong by, somebody has put it right.
 * Otherwise it's taken for sleep, and the server is asked at once: a phone that wakes without a signal, as everybody's
 * does every day, must not lead with last night's warning. So a clock set forward by hand is believed until then.
 */
export function lookAtClock(): void {
  const now = { own: Date.now(), even: evenly() };
  const jump = now.own - last.own - (now.even - last.even);
  const missed = watched > 0 && now.own - last.own >= NO_LOOK_MS;
  last = now;
  // Set back: every answer to come would be from before.
  if (jump <= -JUMP_MS) wokeAt = 0;
  const putRight = jumped(jump);
  if (putRight || jump <= -JUMP_MS || (jump < SLEPT_MS && !missed)) return;
  wokeAt = now.own;
  for (const tell of [...wakers]) tell();
}

/** What a jump of the clock says about how wrong it is. Returns whether that was somebody putting it right. */
function jumped(jump: number): boolean {
  if (Math.abs(jump) < JUMP_MS) return false;
  unsure = true;
  // What was surely past stays so by the clock as it is now; forward only when that put it right (else it's sleep, and
  // that time went by).
  const past = surelyPast();
  if (past !== null && (jump < 0 || past - jump > -LIST_AT_MOST_MS)) setSurelyPast(past - jump);
  // Said of the clock as it was.
  setListClock(0);
  list = null;
  const off = clockOffset();
  if (!clockIsSure()) set(0, false);
  else if (jump < 0) set(Math.abs(off - jump) > OFF_MS ? off - jump : 0, true);
  else if (off && Math.abs(off - jump) < OFF_MS) {
    set(0, true);
    return true;
  } else {
    heard = false;
    askNow = true;
  }
  return false;
}

/** The Windows app's server runs on the device itself: its time is the same wrong one. */
const onThisDevice = () => typeof location !== "undefined" && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

/**
 * Our server's clock can be the wrong one. That the time is further on than the device says is only believed as far as the
 * weather service's list allows, where the browser has that.
 */
const tooFar = (off: number) => off > 0 && !!list && Date.now() + off > list.changed + (evenly() - list.even) + LIST_AT_MOST_MS;

/** What an answer of our own server says. `sentAt`: when it was asked for (`moment()`). */
export function hearServer(res: Pick<Response, "headers">, sentAt: ReturnType<typeof moment>): void {
  // One that was kept on the way or by the browser has an old date.
  if (onThisDevice()) return;
  if (!/no-store/.test(res.headers.get("cache-control") ?? "") || Number(res.headers.get("age")) > 0) return;
  hearDate(res.headers.get("date"), sentAt);
}

/** The `Date` of an answer that came straight from where it was written. */
export function hearDate(written: string | null | undefined, sentAt: ReturnType<typeof moment>): void {
  const date = Date.parse(written ?? "");
  const got = moment();
  // Asleep or set in between: the two ends don't belong together.
  if (!Number.isFinite(date) || Math.abs(got.own - sentAt.own - (got.even - sentAt.even)) > 1_000) return;
  lookAtClock();
  // Written some time between asking and getting it; the date has whole seconds.
  const off = date + 1_000 < sentAt.own ? date + 1_000 - sentAt.own : date > got.own ? date - got.own : 0;
  heard = true;
  unsure = false;
  set(Math.abs(off) > OFF_MS && !tooFar(off) ? off : 0, true);
}
/** Now, or that many milliseconds ago. */
export const moment = (ago = 0) => ({ own: Date.now() - ago, even: evenly() - ago });

/** When the weather service's list of alerts last changed, by its own clock. */
export function hearList(changed: string | undefined): void {
  if (typeof window === "undefined") return;
  lookAtClock();
  const off = clockOff(changed, Date.now());
  setListClock(off);
  const at = Date.parse(changed ?? "");
  if (Number.isFinite(at)) {
    // The same list again tells nothing new, and the time that went by since it was first heard still counts.
    if (list?.changed !== at) {
      list = { changed: at, even: evenly() };
      setSurelyPast(at - Date.now());
    }
  }
  if (off && !heard) set(off, true);
  else if (tooFar(clockOffset())) set(0, true);
}

/** The same from our server's answer. Not while an archive stands in (`from`): its `listChanged` is the last list's from before the outage, and after 20 minutes this clock would look fast. */
export const hearAnswer = ({ from, listChanged }: Pick<AlertsResponse, "from" | "listChanged">): void => void (from || hearList(listChanged));

const ASK_WITHIN_MS = 5_000;
const ASK_AGAIN_MS = 15_000;
const ASK_AT_MOST_MS = 5 * 60_000;
const RELOAD_EVERY_MS = 60_000;

/**
 * Asks our server the time while nothing else has told it, and again when the clock was set; `reload` has everything
 * loaded anew when the clock turned out to be wrong, for when things were loaded is noted by the clock. `look` is for
 * every few seconds. Returns how to stop.
 *
 * Never in step with other pages, and more and more seldom while there's no answer: after an outage thousands would ask
 * at once. And one reload a minute at most: answers that don't agree on the time (a proxy on the way that keeps some)
 * would have each other loaded again without end.
 */
export function watchClock(reload: () => void): { look: () => void; stop: () => void } {
  let asking: ReturnType<typeof setTimeout> | undefined;
  let reloading: ReturnType<typeof setTimeout> | undefined;
  let reloadedAt = -Infinity;
  let askedAt = -Infinity;
  let wait = ASK_AGAIN_MS;
  watched++;
  const ask = async () => {
    askedAt = evenly();
    const sentAt = moment();
    // The smallest answer that nobody keeps.
    await fetch("/api/auth/me", { cache: "no-store" }).then((res) => hearServer(res, sentAt), () => {});
    asking = undefined;
    wait = heard && !unsure ? ASK_AGAIN_MS : Math.min(wait * 2, ASK_AT_MOST_MS);
  };
  const off = onClockChange(() => {
    reloading ??= setTimeout(
      () => {
        reloading = undefined;
        reloadedAt = evenly();
        reload();
      },
      Math.max(0, reloadedAt + RELOAD_EVERY_MS - evenly()),
    );
  });
  return {
    look: () => {
      lookAtClock();
      if (asking || onThisDevice() || (heard && !unsure) || (!askNow && evenly() - askedAt < wait)) return;
      asking = setTimeout(() => void ask(), askNow ? 0 : Math.random() * ASK_WITHIN_MS);
      askNow = false;
    },
    stop: () => {
      watched--;
      off();
      clearTimeout(asking);
      clearTimeout(reloading);
    },
  };
}
