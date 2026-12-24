/**
 * Date and number formatters, each made once and when it's first needed: making one takes a phone longer than formatting
 * a hundred dates with it, and a page asks for the same few again on every draw.
 */
const kept = new Map<string, Intl.DateTimeFormat>();
const MOST = 200;

/** `new Intl.DateTimeFormat(locale, opts)`; throws like it for a zone nobody knows. */
export function dateFormat(locale: string | undefined, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  // In the device's own zone it isn't kept: that zone can change while the app is open.
  if (!opts.timeZone) return new Intl.DateTimeFormat(locale, opts);
  const key = `${locale ?? ""} ${JSON.stringify(opts)}`;
  let f = kept.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, opts);
    if (kept.size >= MOST) kept.clear();
    kept.set(key, f);
  }
  return f;
}

const numbers: (Intl.NumberFormat | undefined)[] = [];

/** Numbers with exactly `digits` decimals, the way the device's language writes them. */
export const numberFormat = (digits: 0 | 1 | 2): Intl.NumberFormat =>
  (numbers[digits] ??= new Intl.NumberFormat(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits }));
