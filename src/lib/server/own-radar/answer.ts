import "server-only";
import { CUT, isOwnSource, OWN_MAXZOOM, OWN_MINZOOM, PAST, readStamp } from "@/lib/radar/own/tiles";
import { canHave, isOn, ownTile } from "./service";

/** What a tile's address asks for, or null when nobody can have asked for that. `side`: as in source.ts; null for a picture that isn't cut. */
export function readTile(p: { src: string; time: string; z: string; x: string; y: string }) {
  const time = readStamp(p.time);
  const row = /^(\d{1,3})\.png$/.exec(p.y);
  // Europe's without Italy, beside Italy's own.
  const cut = p.src === CUT;
  const src = cut ? "opera" : p.src === PAST ? "italy" : p.src;
  if (!isOwnSource(src) || time === null || !row || !/^\d$/.test(p.z) || !/^\d{1,3}$/.test(p.x)) return null;
  const [z, x, y] = [Number(p.z), Number(p.x), Number(row[1])];
  if (z < OWN_MINZOOM || z > OWN_MAXZOOM || x >= 2 ** z || y >= 2 ** z) return null;
  return { src, time, z, x, y, cut, side: cut ? ("rest" as const) : p.src === PAST ? null : undefined };
}

/** A tile made here: "none" where there's no such picture, null where it has nothing on it. Rejects when it can't be had, or not in time. */
export async function madeTile(q: NonNullable<ReturnType<typeof readTile>>): Promise<Uint8Array | null | "none"> {
  if (!isOn(q.src) || (q.cut && !isOn("italy")) || !canHave(q.src, q.time)) return "none";
  return ownTile(q.src, q.time, q.z, q.x, q.y, q.side);
}
