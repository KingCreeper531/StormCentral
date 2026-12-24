/**
 * Units of measure. A unit is what it measures (its dimensions) and its size
 * against a base unit, kept as a fraction so that turning degrees into radians
 * multiplies by exactly `Math.PI / 180`, as the app's TypeScript does.
 */
export interface Unit {
  /** As people read it: "kt", "km/s", or "" for a plain number. */
  name: string;
  num: number;
  den: number;
  /** Powers of the base dimensions, zero ones left out. */
  dims: Readonly<Record<string, number>>;
}

export const PLAIN: Unit = { name: "", num: 1, den: 1, dims: {} };

const base = (name: string, dims: Record<string, number>, num = 1, den = 1): Unit => ({ name, num, den, dims });
const LENGTH = { length: 1 };
const TIME = { time: 1 };
const SPEED = { length: 1, time: -1 };
const ANGLE = { angle: 1 };

/** The units every program knows. A knot is the app's own 1.943844 knots to a meter per second. */
export const UNITS: ReadonlyMap<string, Unit> = new Map(
  [
    base("m", LENGTH),
    base("km", LENGTH, 1000),
    base("mi", LENGTH, 1609.344),
    base("nmi", LENGTH, 1852),
    base("ft", LENGTH, 0.3048),
    base("s", TIME),
    base("ms", TIME, 1, 1000),
    base("min", TIME, 60),
    base("h", TIME, 3600),
    base("mps", SPEED),
    base("kt", SPEED, 1, 1.943844),
    base("mph", SPEED, 1609.344, 3600),
    base("kmh", SPEED, 1000, 3600),
    base("rad", ANGLE),
    base("deg", ANGLE, Math.PI, 180),
    base("dBZ", { reflectivity: 1 }),
    base("dB", { decibel: 1 }),
    base("percent", { percent: 1 }),
    base("px", { pixel: 1 }),
  ].map((u) => [u.name, u]),
);

/** What a unit measures, for messages. */
const KINDS: [string, Record<string, number>][] = [
  ["a length", LENGTH],
  ["a time", TIME],
  ["a speed", SPEED],
  ["an angle", ANGLE],
  ["an echo strength", { reflectivity: 1 }],
  ["an area", { length: 2 }],
  ["a rate", { time: -1 }],
];

const sameDims = (a: Unit["dims"], b: Unit["dims"]) => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
};

/** The same kind of quantity (kt and mps), so one can be turned into the other. */
export const sameKind = (a: Unit, b: Unit) => sameDims(a.dims, b.dims);

/** The same unit, whatever it's called ("km/h" and "kmh"). */
export const sameUnit = (a: Unit, b: Unit) => sameKind(a, b) && Math.abs(a.num * b.den - b.num * a.den) <= 1e-12 * Math.abs(a.num * b.den);

export const isPlain = (u: Unit) => sameUnit(u, PLAIN);

/** What a number in `from` is multiplied by to be in `to`. */
export const factor = (from: Unit, to: Unit) => (from.num * to.den) / (from.den * to.num);

/** "a speed", or "" when there's no everyday word for it. */
export const kindOf = (u: Unit) => KINDS.find(([, d]) => sameDims(u.dims, d))?.[0] ?? "";

function combine(a: Unit, b: Unit, sign: 1 | -1): Unit {
  const dims: Record<string, number> = { ...a.dims };
  for (const [k, p] of Object.entries(b.dims)) {
    dims[k] = (dims[k] ?? 0) + sign * p;
    if (!dims[k]) delete dims[k];
  }
  const unit = sign > 0 ? { num: a.num * b.num, den: a.den * b.den, dims } : { num: a.num * b.den, den: a.den * b.num, dims };
  return named(unit, () => {
    if (!b.name) return a.name;
    if (!a.name) return sign > 0 ? b.name : `1/${wrap(b.name)}`;
    return sign > 0 ? (a.name === b.name ? `${a.name}^2` : `${a.name}*${b.name}`) : `${a.name}/${wrap(b.name)}`;
  });
}

const wrap = (name: string) => (/[*/]/.test(name) ? `(${name})` : name);
/** Nobody reads a unit longer than this. (Multiplied with each other again and again, names would grow without end.) */
const LONGEST = 60;

/** The everyday name when there is one, else the one it was built from. */
function named(u: Omit<Unit, "name">, fallback: () => string): Unit {
  const probe = { ...u, name: "" };
  if (isPlain(probe)) return PLAIN;
  for (const known of UNITS.values()) if (sameUnit(known, probe)) return { ...u, name: known.name };
  const name = fallback();
  return { ...u, name: name.length > LONGEST ? `${name.slice(0, LONGEST - 3)}...` : name };
}

export const times = (a: Unit, b: Unit) => combine(a, b, 1);
export const over = (a: Unit, b: Unit) => combine(a, b, -1);

export function power(u: Unit, n: number): Unit {
  if (n < 0) return over(PLAIN, power(u, -n));
  const dims = Object.fromEntries(Object.entries(u.dims).map(([k, p]) => [k, p * n]));
  return n === 1 ? u : named({ num: u.num ** n, den: u.den ** n, dims }, () => `${wrap(u.name)}^${n}`);
}

/** The unit whose square this is, or null (the root of a plain number is plain). */
export function root(u: Unit): Unit | null {
  if (Object.values(u.dims).some((p) => p % 2)) return null;
  const half = { num: Math.sqrt(u.num), den: Math.sqrt(u.den), dims: Object.fromEntries(Object.entries(u.dims).map(([k, p]) => [k, p / 2])) };
  return named(half, () => u.name.replace(/\^2$/, "") || u.name);
}

/** How a unit reads in a sentence. */
export const say = (u: Unit) => (isPlain(u) ? "a plain number" : u.name);
