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
}
/** One per page or process: there may be several copies of this module. */
const g = globalThis as typeof globalThis & { __stormcentralClock?: State };
const s = (g.__stormcentralClock ??= { offset: 0, checked: false });

/** The time of day. */
export const trueNow = () => Date.now() + s.offset;
/** A moment noted by the device's clock (`Date.now()`, a query's `dataUpdatedAt`) as time of day. 0 is "never" and stays. */
export const trueTime = (own: number) => own && own + s.offset;
/** The other way: what the device's clock says at that moment. */
export const ownTime = (time: number) => time - s.offset;

/** False in a page nobody has told the time yet: then nothing may be hidden for being over. */
export const clockIsSure = () => s.checked || typeof window === "undefined";

export function setClock(offset: number, checked: boolean): void {
  s.offset = offset;
  s.checked = checked;
}
export const clockOffset = () => s.offset;
