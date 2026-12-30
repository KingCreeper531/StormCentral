import "server-only";
import type { LatLon } from "../../geo";
import { placeIn } from "../../world/shape";
import { trueNow } from "../../feeds/true-time";
import type { WorldMapNow, WorldPlaceNow, WorldSourceNow } from "../../world/answers";
import { gravity } from "../../world/order";
import { SOURCES, type WorldSource } from "../../world/sources";
import { mayCallEmpty, tellsOf } from "../../world/tells";
import type { WorldWarning } from "../../world/types";
import { countriesOf, countryAt } from "./country-at";
import { kept, knownOf, looking, shown as compared, soon, want } from "./keep";

/** Nothing where nobody asks for them: a computer at home, or a copy of the app without a server that stays up. */
const shown = () => (kept() ? compared() : []);
const NEVER = { readAt: 0, madeAt: null, unread: 0, undrawn: 0, newestAt: null };
/** Ended since it was read: gone at its minute, not at the next look. */
const current = (now: number) => (w: WorldWarning) => w.ends === null || Date.parse(w.ends) > now;

/** What a source has now, gone through once a second for everybody: Germany has 900 on a bad day. */
const lately = new WeakMap<object, { second: number; out: readonly WorldWarning[]; says?: WorldSourceNow }>();
function has(source: WorldSource, now: number) {
  const known = knownOf(source.id);
  const second = Math.floor(now / 1_000);
  const before = known && lately.get(known);
  if (before?.second === second) return before;
  const fresh: { second: number; out: readonly WorldWarning[]; says?: WorldSourceNow } = { second, out: (known?.warnings ?? []).filter(current(now)) };
  if (known) lately.set(known, fresh);
  return fresh;
}

const sourceNow = (source: WorldSource, now: number): WorldSourceNow => (has(source, now).says ??= sayNow(source, now));
function sayNow(source: WorldSource, now: number): WorldSourceNow {
  const known = knownOf(source.id);
  const { out } = has(source, now);
  const { id, countries, zone, issuer, page, credit, license, leavesOut, ownTitle, notice } = source;
  const tells = tellsOf(known?.read ?? NEVER, source, now, looking(source.id), known?.kept);
  const homeless = out.filter((w) => !w.area || w.area.lacking);
  return {
    id, countries, zone, issuer, page, credit, license,
    ...(leavesOut && { leavesOut }),
    ...(ownTitle && { ownTitle }),
    ...(notice && { notice }),
    // Each of them by what is out now: what the reading counted may have ended since.
    tells: tells.is === "partial" && tells.undrawn && homeless.length && homeless.every((w) => w.atSea) ? { ...tells, sea: true } : tells,
    count: out.length,
    undrawn: [...new Set(homeless.flatMap((w) => w.where.slice(0, 5)))].slice(0, 60),
  };
}

/** One answer for everybody who asks within a few seconds: written and packed once (server/respond). */
const SAME_MS = 5_000;
let last: { at: number; answer: Promise<WorldMapNow> } | null = null;
export function mapNow(): Promise<WorldMapNow> {
  if (!kept()) return Promise.resolve({ off: true, waiting: [], sources: [] });
  want();
  if (last && Date.now() - last.at < SAME_MS) return last.answer;
  const answer = readNow();
  const mine = (last = { at: Date.now(), answer });
  answer.catch(() => {
    if (last === mine) last = null;
  });
  return answer;
}

async function readNow(): Promise<WorldMapNow> {
  await soon(shown().map((x) => x.id), 4_000);
  const now = trueNow();
  return {
    waiting: SOURCES.filter((x) => !x.compared && !x.waitsFor).flatMap((x) => x.countries),
    sources: shown().map((source) => {
      const known = knownOf(source.id);
      return { ...sourceNow(source, now), box: known?.box ?? null, pack: known?.pack ?? null, warnings: [...has(source, now).out] };
    }),
  };
}

/** A neighbour's warning, or one that ends just before the place, within this is named as near. */
const NEAR_KM = 10;
/** Those of our own: the pages have their warnings from elsewhere, and nothing is said of them here. */
const OURS = new Set(["US", "CA", "PR", "VI", "GU", "MP", "AS"]);

/** What a source has at a place, by the shapes as they were drawn. Whatever our outlines say of whose land it is: Norway warns for the sea, and for islands they don't have. */
function holding(source: WorldSource, p: LatLon, now: number): WorldPlaceNow["warnings"] {
  const known = knownOf(source.id);
  if (!known?.box) return [];
  const y = NEAR_KM / 111;
  const x = y / Math.max(0.05, Math.cos((p.lat * Math.PI) / 180));
  const far = ([w, s, e, n]: readonly [number, number, number, number]) => p.lon < w - x || p.lon > e + x || p.lat < s - y || p.lat > n + y;
  if (far(known.box)) return [];
  return has(source, now).out.flatMap((one): WorldPlaceNow["warnings"] => {
    // Its corners are only gone through where it's near: everybody's questions are answered in the app itself.
    const at = known.exact[one.id] && !far(known.boxes[one.id]!) && placeIn(known.exact[one.id]!, p, NEAR_KM);
    return !at ? [] : at === "inside" ? [one] : [{ ...one, near: true }];
  });
}

/**
 * These questions are answered in the app itself, one after the other, and whatever else came in meanwhile goes between two
 * of them: however many ask at once, a US warning waits for one place at the most (./wait.test.ts).
 */
let line: Promise<unknown> = Promise.resolve();
let took = 0;
const rest = () => (took >= 1 ? new Promise((r) => setTimeout(r, Math.min(took, 50))) : undefined);
function inTurn<T>(work: () => T, asker?: AbortSignal): Promise<T> {
  const mine = line.then(async () => {
    // Whoever has gone since is not worked for: the line would only get longer.
    took = 0;
    asker?.throwIfAborted();
    await new Promise((r) => setImmediate(r));
    const began = performance.now();
    try {
      return work();
    } finally {
      took = performance.now() - began;
    }
  });
  // And after each as long a rest as it took: an answer of the US's that needs many steps would else wait for a place at every one.
  line = mine.then(rest, rest);
  return mine;
}

export async function placeNow(p: LatLon, asker?: AbortSignal): Promise<WorldPlaceNow> {
  if (!kept()) return { off: true, home: "without", country: null, sources: [], without: true, warnings: [], empty: false };
  const { home, near } = await inTurn(() => countriesOf(p), asker);
  const foreign = (codes: readonly string[]) => codes.filter((c) => !OURS.has(c));
  const of = (codes: readonly string[]) => shown().filter((x) => x.countries.some((c) => codes.includes(c)));
  const asked = of(foreign(near));
  if (asked.length) {
    want(asked.map((x) => x.id));
    // Norway's first look takes six seconds: worth the wait before "we can't get them" is said.
    await soon(asked.map((x) => x.id), 9_000);
  }
  return inTurn(() => answerFor(p, home, near, asked), asker);
}

function answerFor(p: LatLon, home: string[], near: string[], asked: readonly WorldSource[]): WorldPlaceNow {
  const foreign = (codes: readonly string[]) => codes.filter((c) => !OURS.has(c));
  const now = trueNow();
  const mine = foreign(home);
  const warnings = shown().flatMap((x) => {
    if (!x.shapeless) return holding(x, p, now);
    if (!x.countries.some((c) => mine.includes(c))) return [];
    return has(x, now).out.map((w): WorldPlaceNow["warnings"][number] => (x.shapeless === "everywhere" ? w : { ...w, somewhere: true }));
  });
  // Whoever warns for the place has a say about it, near or not by our outlines.
  const sources = shown().filter((x) => asked.includes(x) || warnings.some((w) => w.source === x.id));
  if (sources.length > asked.length) want();
  // What holds it first, by the country's own order (world/order); of two as grave what has begun before what hasn't. Between two countries nothing is weighed.
  const later = (w: WorldWarning) => Number(Date.parse(w.begins ?? "") > now);
  const far = (w: WorldPlaceNow["warnings"][number]) => (w.near ? 1 : w.somewhere ? 2 : 0);
  warnings.sort((a, b) => far(a) - far(b) || (a.source === b.source ? gravity(b) - gravity(a) || later(a) - later(b) : 0));

  const covered = mine.filter((c) => sources.some((x) => x.countries.includes(c)));
  // Somebody's warning holds here: then it's no place whose country we have nothing of, whatever our outlines say.
  const held = warnings.some((w) => !far(w));
  const is: WorldPlaceNow["home"] = mine.length && covered.length === mine.length ? "ours" : covered.length || held ? "unsure" : "without";
  const said = sources.map((x) => sourceNow(x, now)).sort((a, b) => Number(b.countries.some((c) => home.includes(c))) - Number(a.countries.some((c) => home.includes(c))));
  const without = foreign(near).some((c) => !sources.some((x) => x.countries.includes(c)));
  return {
    home: is,
    country: is === "ours" && mine.length === 1 ? mine[0]! : null,
    ...(said.some((x) => x.tells.is === "partial" && x.tells.sea) && countryAt(p) === null && { offLand: true as const }),
    sources: said,
    without,
    warnings,
    empty: is === "ours" && !without && !held && mayCallEmpty(said.map((x) => x.tells)),
  };
}
