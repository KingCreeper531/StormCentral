/**
 * The right time, on a device whose clock is wrong. "Is this warning over?" goes by the clock: two hours fast, and a
 * tornado warning in effect is gone from the page without a word. So the clock is compared with the time that comes with
 * our server's answers (device-clock.ts), and whatever is about the time of day goes by `trueNow` instead.
 *
 * How long ago something was (how old a stored answer is, when to ask again) stays with the device's own clock, which
 * runs evenly even when it's wrong; `trueTime` makes a time of day of a moment noted by it.
 */
interface State {
  /** Added to the device's clock. */
  offset: number;
  /** In a page: whether anything has said yet that the clock is right, or by how much it's wrong. */
  checked: boolean;
  /** The same by the weather service's own list, which only tells of a clock that's fast (`clockOff`): 0 or below. */
  list: number;
}
/** One per page or process: there may be several copies of this module. */
const g = globalThis as typeof globalThis & { __stormcentralClock?: State };
const s = (g.__stormcentralClock ??= { offset: 0, checked: false, list: 0 });

/** The time of day. */
export const trueNow = () => Date.now() + s.offset;
/** A moment noted by the device's clock (`Date.now()`, a query's `dataUpdatedAt`) as time of day. 0 is "never" and stays. */
export const trueTime = (own: number) => own && own + s.offset;
/** The other way: what the device's clock says at that moment. */
export const ownTime = (time: number) => time - s.offset;

/**
 * Whether an end has passed. Hiding a warning that's in effect is the worst this app can do, and our server's clock can be
 * the wrong one too. So only when every clock says so: the device's own, our server's, and the weather service's. One
 * that shows too long is gone with the weather service's next list, which has only what's in effect.
 *
 * Never on a page that nobody has told the time yet: an alert that shows its end is better than one that's missing.
 */
export function isPast(end: number, now: number): boolean {
  if (typeof window === "undefined") return end <= now;
  return s.checked && end <= now + Math.min(0, -s.offset, s.list - s.offset);
}
export function setListClock(offset: number): void {
  s.list = offset;
}

export function setClock(offset: number, checked: boolean): void {
  s.offset = offset;
  s.checked = checked;
}
export const clockOffset = () => s.offset;
/** Whether anything has told this page the time (since its clock was set). */
export const clockIsSure = () => s.checked;
