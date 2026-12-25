/** The time field of the archive picker: a moment as the clock on the wall shows it in a zone, and back. Apart from lib/radar/archive, which every page starts with. */

const PARTS: Intl.DateTimeFormatOptions = { hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" };

/** A moment's wall-clock fields in a zone (the device's when unset). */
function wallParts(t: number, timeZone: string | undefined) {
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat("en-US", { ...PARTS, timeZone }).formatToParts(t)) p[x.type] = x.value;
  return { y: +p.year!, mo: +p.month!, d: +p.day!, h: +p.hour! % 24, mi: +p.minute!, s: +p.second! };
}

/** `2013-05-20T15:00`, as a `datetime-local` input shows `t` in the zone. */
export function toWallTime(t: number, timeZone?: string): string {
  const w = wallParts(t, timeZone);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${w.y}-${p(w.mo)}-${p(w.d)}T${p(w.h)}:${p(w.mi)}`;
}

/** A `datetime-local` value read as wall-clock time in the zone → epoch ms (null if it isn't one). */
export function fromWallTime(wall: string, timeZone?: string): number | null {
  const m = wall.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/);
  if (!m) return null;
  const asUtc = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!);
  const offset = (t: number) => {
    const w = wallParts(t, timeZone);
    return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - Math.floor(t / 1000) * 1000;
  };
  // The zone's offset then; asked twice, since the first guess can land across a daylight-saving change.
  const guess = asUtc - offset(asUtc);
  const t = asUtc - offset(guess);
  return Number.isFinite(t) ? t : null;
}
