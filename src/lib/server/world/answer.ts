import "server-only";
import { distanceToGeometryKm, geometryContains, type LatLon, type PolygonalGeometry } from "../../geo";
import { decodePack } from "../../hazard-packs";
import { trueNow } from "../../feeds/true-time";
import type { WorldMapNow, WorldPlaceNow, WorldSourceNow } from "../../world/answers";
import { SOURCES, type WorldSource } from "../../world/sources";
import { mayCallEmpty, tellsOf } from "../../world/tells";
import type { WorldWarning } from "../../world/types";
import { countriesNear, countryAt } from "./country-at";
import { kept, knownOf, packOf, shown as compared, soon, want } from "./keep";

/** Nothing where nobody asks for them: a computer at home, or a copy of the app without a server that stays up. */
const shown = () => (kept() ? compared() : []);
const NEVER = { readAt: 0, madeAt: null, unread: 0, undrawn: 0, newestAt: null };
/** Ended since it was read: gone at its minute, not at the next look. */
const current = (now: number) => (w: WorldWarning) => w.ends === null || Date.parse(w.ends) > now;

function sourceNow(source: WorldSource, now: number): WorldSourceNow {
  const known = knownOf(source.id);
  const out = (known?.warnings ?? []).filter(current(now));
  const { id, countries, zone, issuer, page, credit, license, leavesOut, ownTitle } = source;
  return {
    id, countries, zone, issuer, page, credit, license,
    ...(leavesOut && { leavesOut }),
    ...(ownTitle && { ownTitle }),
    tells: tellsOf(known?.read ?? NEVER, source, now),
    count: out.length,
    undrawn: [...new Set(out.filter((w) => !w.area || w.area.lacking).flatMap((w) => w.where.slice(0, 5)))].slice(0, 60),
  };
}

export async function mapNow(): Promise<WorldMapNow> {
  if (!kept()) return { off: true, waiting: [], sources: [] };
  want();
  await soon(shown().map((x) => x.id), 4_000);
  const now = trueNow();
  return {
    waiting: SOURCES.filter((x) => !x.compared && !x.waitsFor).flatMap((x) => x.countries),
    sources: shown().map((source) => {
      const known = knownOf(source.id);
      return { ...sourceNow(source, now), box: known?.box ?? null, pack: known?.pack ?? null, warnings: (known?.warnings ?? []).filter(current(now)) };
    }),
  };
}

/** The shapes of a pack, unpacked once for all places asked about. */
const shapes = new WeakMap<Uint8Array, Map<string, PolygonalGeometry>>();
function shapesOf(pack: string | null): Map<string, PolygonalGeometry> {
  const bytes = pack ? packOf(pack) : undefined;
  if (!bytes) return new Map();
  let got = shapes.get(bytes);
  if (!got) shapes.set(bytes, (got = new Map(decodePack(bytes).map((a) => [a.id, a.geometry!]))));
  return got;
}

const NEAR_KM = 10;
/** Those of our own: the pages have their warnings from elsewhere, and nothing is said of them here. */
const OURS = new Set(["US", "CA", "PR", "VI", "GU", "MP", "AS"]);

export async function placeNow(p: LatLon): Promise<WorldPlaceNow> {
  const near = countriesNear(p).filter((c) => !OURS.has(c));
  const sources = shown().filter((x) => x.countries.some((c) => near.includes(c)));
  if (sources.length) {
    want(sources.map((x) => x.id));
    // Norway's first look takes six seconds: worth the wait before "we can't get them" is said.
    await soon(sources.map((x) => x.id), 9_000);
  }
  const now = trueNow();
  const own = countryAt(p);
  const warnings = sources.flatMap((x) => {
    const known = knownOf(x.id);
    const of = shapesOf(known?.pack ?? null);
    return (known?.warnings ?? []).filter(current(now)).flatMap((w): WorldPlaceNow["warnings"] => {
      const g = of.get(w.id);
      if (!g) return [];
      if (geometryContains(g, p)) return [w];
      return distanceToGeometryKm(g, p) <= NEAR_KM ? [{ ...w, near: true }] : [];
    });
  });
  // What holds it first, by the country's own level; of one level what has begun before what hasn't. Between two countries nothing is weighed.
  const later = (w: WorldWarning) => Number(Date.parse(w.begins ?? "") > now);
  warnings.sort((a, b) => Number(!!a.near) - Number(!!b.near) || (a.source === b.source ? (b.level?.step ?? 0) - (a.level?.step ?? 0) || later(a) - later(b) : 0));
  const said = sources.map((x) => sourceNow(x, now)).sort((a, b) => Number(b.countries.includes(own ?? "")) - Number(a.countries.includes(own ?? "")));
  const without = near.some((c) => !sources.some((x) => x.countries.includes(c))) || !near.length;
  return { country: own, sources: said, without, warnings, empty: !without && !warnings.some((w) => !w.near) && mayCallEmpty(said.map((x) => x.tells)) };
}
