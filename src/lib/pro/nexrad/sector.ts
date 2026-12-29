/**
 * Only the part of a live volume that looks at one storm. Live volumes come in pieces: the first with the scan pattern,
 * then a third of a turn of the antenna each, or a sixth on the fine turns (120 radials either way). The pattern says how
 * many pieces each turn has, so where each begins is known. The first piece of a turn says which way it began, and the
 * antenna always turns the same way: so the pieces that look at the storm are known before they're loaded.
 *
 * When anything is not as the pattern says, everything is loaded: a storm with a piece missing would look like a storm
 * with a hole.
 */
import { cutReader, parseLevel2Volume, recordSize, unpackRecord, volumeDay, VOLUME_HEADER, wayOf, type Level2VolumeResult, type Moment } from "./level2";

/** Which way from the radar, and how far to each side of it, in degrees. */
export interface Toward {
  az: number;
  half: number;
}

type Load = (url: string) => Promise<Uint8Array>;

/** Downloads at a time: there's a page beside this one that wants to load too. */
const AT_ONCE = 6;

/** A piece's records, unpacked. */
function recordsOf(piece: Uint8Array, from: number): Uint8Array[] {
  const dv = new DataView(piece.buffer, piece.byteOffset, piece.byteLength);
  const out: Uint8Array[] = [];
  for (let p = from; p + 4 <= piece.length; ) {
    const size = recordSize(dv, p);
    p += 4;
    if (!size || p + size > piece.length) break;
    const rec = unpackRecord(piece.subarray(p, p + size));
    if (rec) out.push(rec);
    p += size;
  }
  return out;
}

/** The numbers of the turns that are needed: each angle once, the first time, as `parseLevel2Volume` keeps them. */
export function turnsNeeded(turns: readonly { angle: number }[]): number[] {
  return turns.flatMap((t, i) => (turns.slice(0, i).some((u) => Math.round(u.angle * 10) === Math.round(t.angle * 10)) ? [] : [i]));
}

/** Of a turn that began at `from` and comes in so many pieces: those that look at the storm, 0 being the first. */
export function piecesToward(from: number, pieces: number, { az, half }: Toward): number[] {
  const wide = 360 / pieces;
  return Array.from({ length: pieces }, (_, k) => k).filter((k) => {
    const middle = from + (k + 0.5) * wide;
    return Math.abs(((((az - middle) % 360) + 540) % 360) - 180) <= half + wide / 2;
  });
}

export async function sectorOf(urls: readonly string[], load: Load, moment: Moment, toward: Toward): Promise<Level2VolumeResult> {
  const have = new Map<number, Uint8Array>();
  const bring = async (numbers: readonly number[]) => {
    const todo = numbers.filter((i) => !have.has(i) && i < urls.length);
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        for (let i = todo.shift(); i != null; i = todo.shift()) have.set(i, await load(urls[i]!));
      }),
    );
  };
  await bring([0]);
  const wanted = await piecesWanted();
  await bring(wanted ?? urls.map((_, i) => i));
  const pieces = [...have].sort((a, b) => a[0] - b[0]).map(([, b]) => b);
  const joined = new Uint8Array(pieces.reduce((n, b) => n + b.length, 0));
  let at = 0;
  for (const b of pieces) {
    joined.set(b, at);
    at += b.length;
  }
  return parseLevel2Volume(joined, moment);

  /** Which way a piece looks, when it's all of a turn's piece that it should be. */
  function whole(piece: number, turn: number, pieces: number) {
    const recs = recordsOf(have.get(piece)!, 0);
    const way = recs.length === 1 ? wayOf(recs[0]!, volumeDay(have.get(0)!)) : null;
    return way && way.turn === turn + 1 && Math.abs(((way.till - way.from + 360) % 360) - 360 / pieces) <= 3 ? way : null;
  }

  /** Null when the volume isn't as its pattern says. */
  async function piecesWanted(): Promise<number[] | null> {
    const first = have.get(0)!;
    const reader = cutReader(first, moment, null);
    for (const rec of recordsOf(first, VOLUME_HEADER)) reader.read(rec);
    const turns = reader.turns();
    let next = 1;
    const starts = turns.map((t) => (next += t.pieces) - t.pieces);
    // A scan can stop before its highest turns when there's nothing up there, but only after a whole turn.
    if (!turns.length || !(next === urls.length || starts.includes(urls.length))) return null;
    const needed = turnsNeeded(turns).filter((i) => starts[i]! < urls.length);
    await bring(needed.map((i) => starts[i]!));
    const out: number[] = [];
    /** Each needed piece's turn, and which way it should begin to look. */
    const expected: { k: number; i: number; from: number }[] = [];
    for (const i of needed) {
      const { pieces } = turns[i]!;
      const way = whole(starts[i]!, i, pieces);
      if (!way) return null;
      for (const n of piecesToward(way.from, pieces, toward)) {
        out.push(starts[i]! + n);
        expected.push({ k: starts[i]! + n, i, from: way.from + (n * 360) / pieces });
      }
    }
    await bring(out);
    // Each of them, or a hole in the storm would pass for clear air. A piece of something else in between moves the rest along.
    const ok = expected.every(({ k, i, from }) => {
      const way = k < urls.length && whole(k, i, turns[i]!.pieces);
      return way && Math.abs(((((way.from - from) % 360) + 540) % 360) - 180) <= 180 / turns[i]!.pieces;
    });
    return ok ? out : null;
  }
}
